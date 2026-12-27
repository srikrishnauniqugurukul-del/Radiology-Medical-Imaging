// src/components/PortalLayout.tsx
import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  CalendarCheck2,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Command,
  CreditCard,
  Database,
  FileCheck2,
  FilePlus2,
  FileText,
  HardDrive,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Maximize2,
  Menu,
  Minimize2,
  Monitor,
  Phone,
  Search,
  Server,
  Settings,
  ShieldCheck,
  Stethoscope,
  UploadCloud,
  UserCheck,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { BongoLogo } from './BongoLogo';
import { useAuth } from '../context/AuthContext';
import { authFetch } from '../lib/firebase';
import type { NotificationRecord } from '../types/bongo';

export type PortalMode = 'admin' | 'client' | 'radiologist' | 'customer';

interface NavItem {
  label: string;
  labelBn: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_NAV: NavItem[] = [
  { label: 'Dashboard', labelBn: 'ড্যাশবোর্ড', path: '/admin/dashboard', icon: LayoutDashboard },
  { label: 'All Orders', labelBn: 'সব অর্ডার', path: '/admin/orders', icon: ClipboardList },
  { label: 'All Studies', labelBn: 'সব স্টাডি', path: '/admin/studies', icon: Database },
  { label: 'Companies & Centers', labelBn: 'সেন্টার সমূহ', path: '/admin/companies', icon: Building2 },
  { label: 'Radiologists', labelBn: 'রেডিওলজিস্ট', path: '/admin/radiologists', icon: Stethoscope },
  { label: 'Users & Roles', labelBn: 'ইউজার ও রোল', path: '/admin/users', icon: Users },
  { label: 'DICOM Connectors', labelBn: 'ডেস্কটপ কানেক্টর', path: '/admin/devices', icon: Monitor },
  { label: 'PACS & Reports', labelBn: 'প্যাকস ও রিপোর্ট', path: '/admin/reports', icon: FileCheck2 },
  { label: 'Analytics', labelBn: 'অ্যানালিটিক্স', path: '/admin/analytics', icon: BarChart3 },
  { label: 'Billing', labelBn: 'বিলিং', path: '/admin/billing', icon: CreditCard },
  { label: 'Server Monitor', labelBn: 'সার্ভার মনিটর', path: '/admin/server-monitor', icon: Server },
  { label: 'Audit Logs', labelBn: 'অডিট লগ', path: '/admin/audit-logs', icon: ShieldCheck },
  { label: 'Settings', labelBn: 'সেটিংস', path: '/admin/settings', icon: Settings },
];

const CLIENT_NAV: NavItem[] = [
  { label: 'Dashboard', labelBn: 'ড্যাশবোর্ড', path: '/client/dashboard', icon: LayoutDashboard },
  { label: 'New Study', labelBn: 'নতুন স্টাডি', path: '/client/orders/new', icon: FilePlus2 },
  { label: 'Orders / Worklist', labelBn: 'অর্ডার তালিকা', path: '/client/orders', icon: ClipboardList },
  { label: 'Upload DICOM', labelBn: 'ডাইকম আপলোড', path: '/client/upload', icon: UploadCloud },
  { label: 'Reports', labelBn: 'রিপোর্টস', path: '/client/reports', icon: FileText },
  { label: 'Patients', labelBn: 'রোগী তালিকা', path: '/client/patients', icon: Users },
  { label: 'Desktop Bridge', labelBn: 'ডেস্কটপ ব্রিজ', path: '/desktop/devices', icon: HardDrive },
  { label: 'Billing', labelBn: 'বিলিং', path: '/client/billing', icon: CreditCard },
  { label: 'Settings', labelBn: 'সেটিংস', path: '/client/settings', icon: Settings },
  { label: 'Support', labelBn: 'সাপোর্ট', path: '/support', icon: HelpCircle },
];

const RADIOLOGIST_NAV: NavItem[] = [
  { label: 'Dashboard', labelBn: 'ড্যাশবোর্ড', path: '/radiologist/dashboard', icon: LayoutDashboard },
  { label: 'Smart Worklist', labelBn: 'স্মার্ট ওয়ার্কলিস্ট', path: '/radiologist/worklist', icon: ClipboardList },
  { label: 'Templates Library', labelBn: 'টেমপ্লেট লাইব্রেরি', path: '/radiologist/templates', icon: FileText },
  { label: 'Completed History', labelBn: 'রিপোর্ট হিস্ট্রি', path: '/radiologist/history', icon: CheckCircle2 },
  { label: 'Notifications', labelBn: 'নোটিফিকেশন', path: '/notifications', icon: Bell },
  { label: 'Support & About', labelBn: 'সাপোর্ট', path: '/support', icon: HelpCircle },
];

const CUSTOMER_NAV: NavItem[] = [
  { label: 'Dashboard', labelBn: 'কাস্টমার হোম', path: '/customer/dashboard', icon: LayoutDashboard },
  { label: 'My Reports & Scans', labelBn: 'আমার রিপোর্ট ও স্ক্যান', path: '/customer/reports', icon: FileText },
  { label: 'Book a Scan', labelBn: 'নতুন স্ক্যান বুকিং', path: '/customer/book', icon: CalendarPlus },
  { label: 'Appointments', labelBn: 'অ্যাপয়েন্টমেন্ট', path: '/customer/appointments', icon: CalendarCheck2 },
  { label: 'Verify Report', labelBn: 'রিপোর্ট যাচাই', path: '/customer/verify', icon: ShieldCheck },
  { label: 'Bills & Receipts', labelBn: 'বিল ও রসিদ', path: '/customer/billing', icon: CreditCard },
  { label: 'Profile & Family', labelBn: 'প্রোফাইল ও পরিবার', path: '/customer/profile', icon: UserCircle2 },
  { label: 'Help & Support', labelBn: 'হেল্প ও সাপোর্ট', path: '/customer/support', icon: HelpCircle },
];

interface PortalLayoutProps {
  mode: PortalMode;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function PortalLayout({ mode, title, subtitle, actions, children }: PortalLayoutProps) {
  const { profile, organization, organizations, switchOrganization, lang, setLang, apiOffline, refreshProfile } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [expandedMainView, setExpandedMainView] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  const isDarkWorkspace = mode === 'admin' || mode === 'radiologist';
  const navItems =
    mode === 'admin'
      ? ADMIN_NAV
      : mode === 'radiologist'
        ? RADIOLOGIST_NAV
        : mode === 'customer'
          ? CUSTOMER_NAV
          : CLIENT_NAV;

  useEffect(() => {
    let active = true;
    authFetch('/api/notifications')
      .then((r) => (r.ok ? r.json() : { notifications: [] }))
      .then((data) => {
        if (active) setNotifications(data.notifications || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [location.pathname]);

  // Bongo Keyboard Command Center (Ctrl+K / Cmd+K)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markRead = async (id: number) => {
    await authFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const quickCommands = [
    ...navItems.map((i) => ({ label: i.label, path: i.path, group: mode.toUpperCase() })),
    ...(profile?.canAccessAdmin ? [{ label: 'Switch to Super Admin Server (Panel C)', path: '/admin/dashboard', group: 'PORTAL' }] : []),
    { label: 'Switch to Diagnostic Center Portal (Panel D)', path: '/client/dashboard', group: 'PORTAL' },
    ...(profile?.canAccessRadiologist ? [{ label: 'Switch to Radiologist Workstation (Panel E)', path: '/radiologist/worklist', group: 'PORTAL' }] : []),
    { label: 'Switch to Customer / Patient Portal', path: '/customer/dashboard', group: 'PORTAL' },
    { label: 'Book a New Radiology Scan (Customer)', path: '/customer/book', group: 'ACTION' },
    { label: 'Verify Signed Report Hash / QR', path: '/customer/verify', group: 'ACTION' },
    { label: 'Create New Order & Upload DICOM', path: '/client/orders/new', group: 'ACTION' },
    { label: 'Support & Platform About (Ph: 9002413094)', path: '/support', group: 'HELP' },
  ].filter((c) => !cmdQuery.trim() || c.label.toLowerCase().includes(cmdQuery.toLowerCase()));

  return (
    <div className={`min-h-screen flex ${isDarkWorkspace ? 'bg-[#031522] text-[#F2F6FA]' : 'bg-[#F2F6FA] text-slate-900'}`}>
      {/* Sidebar — Strictly locked #061E30 Navy */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#061E30] text-white flex flex-col border-r border-white/10 transition-transform duration-200 ${
          sidebarCollapsed ? 'lg:hidden' : 'lg:static lg:translate-x-0'
        } ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
          <Link
            to={
              mode === 'admin'
                ? '/admin/dashboard'
                : mode === 'radiologist'
                  ? '/radiologist/worklist'
                  : mode === 'customer'
                    ? '/customer/dashboard'
                    : '/client/dashboard'
            }
          >
            <BongoLogo variant="dark" size="sm" />
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-slate-300 hover:text-white rounded-md"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Role Portal Switcher — Seamless switching across Admin, Center, Doctor & Customer Panels */}
        <div className="px-3 pt-3 pb-2 border-b border-white/10">
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#031522] rounded-lg text-[11px] font-medium">
            {profile?.canAccessAdmin && (
              <button
                type="button"
                onClick={() => navigate('/admin/dashboard')}
                className={`py-1.5 px-2 rounded-md transition-colors whitespace-nowrap ${
                  mode === 'admin' ? 'bg-[#087CF0] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Admin
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/client/dashboard')}
              className={`py-1.5 px-2 rounded-md transition-colors whitespace-nowrap ${
                mode === 'client' ? 'bg-[#087CF0] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Center
            </button>
            {profile?.canAccessRadiologist && (
              <button
                type="button"
                onClick={() => navigate('/radiologist/worklist')}
                className={`py-1.5 px-2 rounded-md transition-colors whitespace-nowrap ${
                  mode === 'radiologist' ? 'bg-[#087CF0] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Doctor
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/customer/dashboard')}
              className={`py-1.5 px-2 rounded-md transition-colors whitespace-nowrap ${
                mode === 'customer' ? 'bg-[#087CF0] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Customer
            </button>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.path || (item.path !== '/client/orders' && location.pathname.startsWith(item.path + '/'));
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#087CF0] text-white shadow-sm'
                    : 'text-slate-300 hover:bg-[#082B40] hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#00D9F5]/80'}`} />
                <span className="truncate">{lang === 'bn' ? item.labelBn : item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Bottom Profile & Owner Support Strip */}
        <div className="p-3 border-t border-white/10 space-y-2 shrink-0 bg-[#041624]">
          <div className="flex items-center gap-2 text-xs text-slate-300 px-2">
            <Phone className="w-3.5 h-3.5 text-[#FFAA00] shrink-0" />
            <span className="truncate">Helpdesk: +91 9002413094</span>
          </div>
          <div className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-[#082B40]/70">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{profile?.fullName || 'Authorized User'}</div>
              <div className="text-[11px] text-[#00D9F5] truncate">{profile?.role || 'Member'}</div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/')}
              title="Switch Workspace Portal"
              className="p-1.5 text-slate-300 hover:text-[#00D9F5] hover:bg-white/5 rounded-md transition-colors shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header
          className={`h-16 px-4 lg:px-6 flex items-center justify-between gap-4 border-b shrink-0 ${
            isDarkWorkspace
              ? 'bg-[#061E30]/90 border-white/10 text-white'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`lg:hidden p-2 rounded-lg ${isDarkWorkspace ? 'hover:bg-white/10' : 'hover:bg-slate-100'}`}
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-base lg:text-lg truncate leading-tight">{title}</h1>
              {subtitle && (
                <p className={`text-xs truncate ${isDarkWorkspace ? 'text-slate-400' : 'text-slate-500'}`}>
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {actions}

            {/* Expand Reports / Main Workspace View Toggle */}
            <button
              type="button"
              onClick={() => {
                const next = !expandedMainView;
                setExpandedMainView(next);
                setSidebarCollapsed(next);
              }}
              className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                expandedMainView
                  ? 'bg-[#087CF0] border-[#087CF0] text-white'
                  : isDarkWorkspace
                    ? 'bg-[#082B40] border-white/10 text-slate-200 hover:border-[#00D9F5]/50'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
              title="Expand Main Section & Increase Report View"
            >
              {expandedMainView ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{expandedMainView ? 'Standard View' : 'Expand View'}</span>
            </button>

            {/* Bongo Keyboard Command Center trigger */}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className={`hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs border transition-colors whitespace-nowrap ${
                isDarkWorkspace
                  ? 'bg-[#031522] border-white/10 text-slate-300 hover:border-[#00D9F5]/50'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
              }`}
              title="Bongo Keyboard Command Center (Ctrl+K)"
            >
              <Command className="w-3.5 h-3.5" />
              <span>Quick Jump</span>
              <span className="font-mono text-[10px] opacity-70">Ctrl K</span>
            </button>

            {/* English / Bengali Language Switch */}
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                isDarkWorkspace
                  ? 'bg-[#082B40] border-white/10 text-slate-200 hover:border-[#00D9F5]/40'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {lang === 'en' ? 'বাংলা' : 'English'}
            </button>

            {/* Organization Selector (Center Context) */}
            {organizations.length > 1 && profile?.canAccessAdmin ? (
              <select
                value={organization?.id ?? ''}
                onChange={(e) => switchOrganization(Number(e.target.value))}
                className={`hidden sm:block text-xs font-medium rounded-lg px-2.5 py-1.5 border max-w-[200px] truncate ${
                  isDarkWorkspace
                    ? 'bg-[#082B40] border-white/15 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-800'
                }`}
                aria-label="Active Diagnostic Center"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
            ) : organization ? (
              <div
                className={`hidden sm:flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border ${
                  isDarkWorkspace
                    ? 'bg-[#082B40] border-white/10 text-slate-200'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 text-[#087CF0]" />
                <span className="max-w-[160px] truncate">{organization.name}</span>
              </div>
            ) : null}

            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className={`relative p-2 rounded-lg border transition-colors ${
                  isDarkWorkspace
                    ? 'bg-[#082B40] border-white/10 text-slate-200 hover:text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  className={`absolute right-0 mt-2 w-80 sm:w-96 rounded-xl shadow-xl border z-50 overflow-hidden ${
                    isDarkWorkspace
                      ? 'bg-[#061E30] border-white/15 text-white'
                      : 'bg-white border-slate-200 text-slate-900'
                  }`}
                >
                  <div className="px-4 py-3 border-b border-current/10 flex items-center justify-between">
                    <span className="font-display font-semibold text-sm">Clinical Notifications</span>
                    <Link
                      to="/notifications"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-[#087CF0] hover:underline"
                    >
                      View all
                    </Link>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-current/10">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs opacity-70">No notifications yet.</div>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <div
                          key={n.id}
                          onClick={() => markRead(n.id)}
                          className={`px-4 py-3 cursor-pointer transition-colors ${
                            !n.isRead
                              ? isDarkWorkspace
                                ? 'bg-[#082B40]/60'
                                : 'bg-blue-50/60'
                              : 'opacity-75'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs font-semibold leading-snug">{n.title}</div>
                            {!n.isRead && <span className="text-[10px] font-semibold text-[#00D9F5] shrink-0">NEW</span>}
                          </div>
                          <p className="text-xs opacity-80 mt-0.5 leading-relaxed">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Scrollable Viewport */}
        <main className={`flex-1 overflow-x-hidden transition-all ${expandedMainView ? 'p-4 lg:p-8 text-[15px]' : 'p-4 lg:p-6'}`}>
          {apiOffline && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>
                  Backend API server is not connected on <strong>{window.location.hostname}</strong> (static host / HTTP 404). Live patient orders, studies, and reports require the full-stack server URL.
                </span>
              </div>
              <button
                type="button"
                onClick={() => refreshProfile()}
                className="font-semibold underline hover:text-amber-800 shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Bongo Keyboard Command Center Modal */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-start justify-center pt-20 px-4"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl bg-[#061E30] border border-[#00D9F5]/30 text-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10">
              <Search className="w-4 h-4 text-[#00D9F5]" />
              <input
                type="text"
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Bongo Command Center — jump to module, worklist, or tool..."
                className="flex-1 bg-transparent text-sm text-white placeholder-slate-400 focus:outline-none"
              />
              <button type="button" onClick={() => setCmdOpen(false)} className="text-xs text-slate-400 hover:text-white">
                ESC
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-white/5">
              {quickCommands.map((c) => (
                <button
                  key={c.path + c.label}
                  type="button"
                  onClick={() => {
                    navigate(c.path);
                    setCmdOpen(false);
                    setCmdQuery('');
                  }}
                  className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-[#082B40] transition-colors"
                >
                  <span className="text-sm text-slate-100">{c.label}</span>
                  <span className="text-[11px] font-mono text-[#00D9F5]">{c.group}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
