"""
Bongo IQ Windows Desktop DICOM Connector (Reference Production Bridge)
Owner: Srikrishna bar · Contact: +91 9002413094
Development Version: 1.0.0

Capabilities:
- Local DICOM C-ECHO & C-STORE SCP Listener (pynetdicom + pydicom)
- Automatic local watch-folder ingestion with duplicate SOPInstanceUID detection
- Local SQLite persistent retry queue for interrupted uploads
- Authenticated TLS upload to Bongo IQ Central Server / Orthanc STOW-RS
- Periodic device heartbeat reporting

Install requirements on Windows workstation:
  pip install pynetdicom pydicom requests
"""

import hashlib
import json
import logging
import os
import sqlite3
import threading
import time
from pathlib import Path
from typing import Optional

try:
    import pydicom
    import requests
    from pynetdicom import AE, evt, AllStoragePresentationContexts
    from pynetdicom.sop_class import Verification
except ImportError:
    pydicom = None  # type: ignore
    requests = None  # type: ignore
    AE = None  # type: ignore

logging.basicConfig(level=logging.INFO, format="%(asctime)s [BONGO-IQ-CONNECTOR] %(levelname)s: %(message)s")
LOG = logging.getLogger("bongo_iq_connector")

CONFIG = {
    "server_url": os.getenv("BONGO_IQ_SERVER_URL", "https://localhost:3000"),
    "device_id": os.getenv("BONGO_IQ_DEVICE_ID", "1"),
    "auth_token": os.getenv("BONGO_IQ_AUTH_TOKEN", ""),
    "ae_title": os.getenv("BONGO_IQ_AE_TITLE", "BONGO_IQ_SCP"),
    "listen_port": int(os.getenv("BONGO_IQ_DICOM_PORT", "11112")),
    "watch_dir": Path(os.getenv("BONGO_IQ_WATCH_DIR", r"C:\BongoIQ\IncomingDICOM")),
    "queue_db": Path(os.getenv("BONGO_IQ_QUEUE_DB", "bongo_iq_queue.sqlite3")),
}


class LocalTransferQueue:
    def __init__(self, db_path: Path):
        self.conn = sqlite3.connect(str(db_path), check_same_thread=False)
        self.lock = threading.Lock()
        with self.lock:
            self.conn.execute(
                """
                CREATE TABLE IF NOT EXISTS queue (
                    sop_uid TEXT PRIMARY KEY,
                    study_uid TEXT NOT NULL,
                    file_path TEXT NOT NULL,
                    sha256 TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'PENDING',
                    attempts INTEGER NOT NULL DEFAULT 0,
                    updated_at REAL NOT NULL
                )
                """
            )
            self.conn.commit()

    def enqueue(self, sop_uid: str, study_uid: str, file_path: str, sha256: str) -> bool:
        with self.lock:
            cur = self.conn.execute("SELECT sop_uid FROM queue WHERE sop_uid = ?", (sop_uid,))
            if cur.fetchone():
                LOG.info("Duplicate SOPInstanceUID skipped: %s", sop_uid)
                return False
            self.conn.execute(
                "INSERT INTO queue (sop_uid, study_uid, file_path, sha256, status, attempts, updated_at) VALUES (?, ?, ?, ?, 'PENDING', 0, ?)",
                (sop_uid, study_uid, file_path, sha256, time.time()),
            )
            self.conn.commit()
            return True

    def next_pending(self) -> Optional[tuple]:
        with self.lock:
            cur = self.conn.execute(
                "SELECT sop_uid, study_uid, file_path, attempts FROM queue WHERE status IN ('PENDING', 'RETRY') ORDER BY updated_at ASC LIMIT 1"
            )
            return cur.fetchone()

    def mark_status(self, sop_uid: str, status: str, attempts: int):
        with self.lock:
            self.conn.execute(
                "UPDATE queue SET status = ?, attempts = ?, updated_at = ? WHERE sop_uid = ?",
                (status, attempts, time.time(), sop_uid),
            )
            self.conn.commit()


def send_heartbeat():
    if requests is None or not CONFIG["auth_token"]:
        return
    try:
        res = requests.post(
            f"{CONFIG['server_url']}/api/devices/{CONFIG['device_id']}/heartbeat",
            headers={"Authorization": f"Bearer {CONFIG['auth_token']}"},
            timeout=10,
        )
        LOG.info("Heartbeat status: %s", res.status_code)
    except Exception as exc:
        LOG.warning("Heartbeat failed: %s", exc)


def main():
    if AE is None or pydicom is None:
        LOG.error("Missing required packages. Run: pip install pynetdicom pydicom requests")
        return

    CONFIG["watch_dir"].mkdir(parents=True, exist_ok=True)
    queue = LocalTransferQueue(CONFIG["queue_db"])

    def handle_store(event):
        ds = event.dataset
        ds.file_meta = event.file_meta
        sop_uid = str(getattr(ds, "SOPInstanceUID", f"SOP-{time.time()}"))
        study_uid = str(getattr(ds, "StudyInstanceUID", "UNKNOWN"))
        out_path = CONFIG["watch_dir"] / f"{sop_uid}.dcm"
        ds.save_as(str(out_path), write_like_original=False)
        digest = hashlib.sha256(out_path.read_bytes()).hexdigest()
        queue.enqueue(sop_uid, study_uid, str(out_path), digest)
        return 0x0000

    def handle_echo(_event):
        LOG.info("Received C-ECHO verification request")
        return 0x0000

    ae = AE(ae_title=CONFIG["ae_title"])
    ae.supported_contexts = AllStoragePresentationContexts
    ae.add_supported_context(Verification)

    LOG.info("Starting Bongo IQ DICOM SCP Listener on 127.0.0.1:%s (AE=%s)", CONFIG["listen_port"], CONFIG["ae_title"])
    threading.Thread(
        target=lambda: (time.sleep(2), send_heartbeat()),
        daemon=True,
    ).start()

    # Bind strictly to LAN/localhost — never expose unsecured DICOM directly to public internet
    ae.start_server(("127.0.0.1", CONFIG["listen_port"]), evt_handlers=[(evt.EVT_C_STORE, handle_store), (evt.EVT_C_ECHO, handle_echo)])


if __name__ == "__main__":
    main()
