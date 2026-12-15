// src/App.tsx
import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { BongoLogo } from './components/BongoLogo';
import { LoginPage } from './pages/LoginPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdminModulesPage } from './pages/AdminModulesPage';
import { ClientDashboardPage } from './pages/ClientDashboardPage';
import { OrdersWorklistPage } from './pages/OrdersWorklistPage';
import { NewOrderWizardPage } from './pages/NewOrderWizardPage';
import { ReportDetailPage } from './pages/ReportDetailPage';
import { DicomViewerPage } from './pages/DicomViewerPage';
import { RadiologistWorklistPage } from './pages/RadiologistWorklistPage';
import { RadiologistWorkstationPage } from './pages/RadiologistWorkstationPage';
import { CustomerDashboardPage } from './pages/CustomerDashboardPage';
import { CustomerReportsPage } from './pages/CustomerReportsPage';
import { CustomerBookScanPage } from './pages/CustomerBookScanPage';
import { CustomerModulesPage } from './pages/CustomerModulesPage';

function RequireAuthRoute({
  children,
  requireAdmin = false,
  requireRadiologist = false,
}: {
  children: React.ReactNode;
  requireAdmin?: boolean;
  requireRadiologist?: boolean;
}) {
  const { firebaseUser, profile, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#031522] flex flex-col items-center justify-center gap-3 text-white">
        <BongoLogo variant="dark" size="md" />
        <div className="text-xs text-slate-400 font-mono">Authenticating Bongo IQ session...</div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <Navigate to="/login" replace />;
  }

  if (requireAdmin && !profile.canAccessAdmin) {
    return <Navigate to="/client/dashboard" replace />;
  }

  if (requireRadiologist && !profile.canAccessRadiologist) {
    return <Navigate to="/client/dashboard" replace />;
  }

  return <>{children}</>;
}

function DefaultRedirect() {
  const { profile, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#031522] flex items-center justify-center">
        <BongoLogo variant="dark" size="md" />
      </div>
    );
  }
  if (!profile) return <Navigate to="/login" replace />;
  const pref = sessionStorage.getItem('bongo_preferred_portal');
  if (pref === 'admin' && profile.canAccessAdmin) return <Navigate to="/admin/dashboard" replace />;
  if (pref === 'radiologist' && profile.canAccessRadiologist) return <Navigate to="/radiologist/worklist" replace />;
  if (pref === 'customer' || profile.role === 'Customer / Patient') return <Navigate to="/customer/dashboard" replace />;
  return <Navigate to="/client/dashboard" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<DefaultRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<LoginPage />} />

          {/* Panel C: Main Server & Super Admin Routes */}
          <Route
            path="/admin/dashboard"
            element={
              <RequireAuthRoute requireAdmin>
                <AdminDashboardPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/admin/orders"
            element={
              <RequireAuthRoute requireAdmin>
                <OrdersWorklistPage mode="admin" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/admin/studies"
            element={
              <RequireAuthRoute requireAdmin>
                <OrdersWorklistPage mode="admin" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/admin/companies"
            element={
              <RequireAuthRoute requireAdmin>
                <AdminModulesPage mode="admin" view="companies" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/admin/branches"
            element={
              <RequireAuthRoute requireAdmin>
                <AdminModulesPage mode="admin" view="companies" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/admin/radiologists"
            element={
              <RequireAuthRoute requireAdmin>
                <AdminModulesPage mode="admin" view="users" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/admin/users"
            element={
              <RequireAuthRoute requireAdmin>
                <AdminModulesPage mode="admin" view="users" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/admin/devices"
            element={
              <RequireAuthRoute requireAdmin>
                <AdminModulesPage mode="admin" view="devices" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/admin/pacs"
            element={
              <RequireAuthRoute requireAdmin>
                <AdminModulesPage mode="admin" view="server-monitor" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/admin/reports"
            element={
              <RequireAuthRoute requireAdmin>
                <OrdersWorklistPage mode="admin" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/admin/analytics"
            element={
              <RequireAuthRoute requireAdmin>
                <AdminDashboardPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/admin/billing"
            element={
              <RequireAuthRoute requireAdmin>
                <AdminModulesPage mode="admin" view="billing" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/admin/server-monitor"
            element={
              <RequireAuthRoute requireAdmin>
                <AdminModulesPage mode="admin" view="server-monitor" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/admin/audit-logs"
            element={
              <RequireAuthRoute requireAdmin>
                <AdminModulesPage mode="admin" view="audit-logs" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/admin/settings"
            element={
              <RequireAuthRoute requireAdmin>
                <AdminModulesPage mode="admin" view="support" />
              </RequireAuthRoute>
            }
          />

          {/* Panel D: Company & Diagnostic Center Client Portal Routes */}
          <Route
            path="/client/dashboard"
            element={
              <RequireAuthRoute>
                <ClientDashboardPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/client/orders"
            element={
              <RequireAuthRoute>
                <OrdersWorklistPage mode="client" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/client/orders/new"
            element={
              <RequireAuthRoute>
                <NewOrderWizardPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/client/orders/:id"
            element={
              <RequireAuthRoute>
                <ReportDetailPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/client/upload"
            element={
              <RequireAuthRoute>
                <NewOrderWizardPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/client/patients"
            element={
              <RequireAuthRoute>
                <AdminModulesPage mode="client" view="patients" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/client/reports"
            element={
              <RequireAuthRoute>
                <OrdersWorklistPage mode="client" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/client/reports/:id"
            element={
              <RequireAuthRoute>
                <ReportDetailPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/client/billing"
            element={
              <RequireAuthRoute>
                <AdminModulesPage mode="client" view="billing" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/client/settings"
            element={
              <RequireAuthRoute>
                <AdminModulesPage mode="client" view="support" />
              </RequireAuthRoute>
            }
          />

          {/* Panel E: Radiologist Reporting Workstation Routes */}
          <Route
            path="/radiologist/dashboard"
            element={
              <RequireAuthRoute requireRadiologist>
                <RadiologistWorklistPage section="dashboard" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/radiologist/worklist"
            element={
              <RequireAuthRoute requireRadiologist>
                <RadiologistWorklistPage section="worklist" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/radiologist/studies/:id"
            element={
              <RequireAuthRoute requireRadiologist>
                <RadiologistWorkstationPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/radiologist/report/:id"
            element={
              <RequireAuthRoute requireRadiologist>
                <RadiologistWorkstationPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/radiologist/templates"
            element={
              <RequireAuthRoute requireRadiologist>
                <RadiologistWorklistPage section="templates" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/radiologist/history"
            element={
              <RequireAuthRoute requireRadiologist>
                <RadiologistWorklistPage section="history" />
              </RequireAuthRoute>
            }
          />

          {/* Customer / Patient Self-Service Portal Routes */}
          <Route
            path="/customer/dashboard"
            element={
              <RequireAuthRoute>
                <CustomerDashboardPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/customer/reports"
            element={
              <RequireAuthRoute>
                <CustomerReportsPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/customer/reports/:id"
            element={
              <RequireAuthRoute>
                <ReportDetailPage mode="customer" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/customer/book"
            element={
              <RequireAuthRoute>
                <CustomerBookScanPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/customer/appointments"
            element={
              <RequireAuthRoute>
                <CustomerModulesPage view="appointments" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/customer/verify"
            element={
              <RequireAuthRoute>
                <CustomerModulesPage view="verify" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/customer/billing"
            element={
              <RequireAuthRoute>
                <CustomerModulesPage view="billing" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/customer/profile"
            element={
              <RequireAuthRoute>
                <CustomerModulesPage view="profile" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/customer/support"
            element={
              <RequireAuthRoute>
                <CustomerModulesPage view="support" />
              </RequireAuthRoute>
            }
          />

          {/* Dedicated Full-Screen Medical Image-Only DICOM Viewer */}
          <Route
            path="/viewer/:studyId"
            element={
              <RequireAuthRoute>
                <DicomViewerPage />
              </RequireAuthRoute>
            }
          />

          {/* Shared Platform Routes */}
          <Route
            path="/desktop/devices"
            element={
              <RequireAuthRoute>
                <AdminModulesPage mode="client" view="devices" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/notifications"
            element={
              <RequireAuthRoute>
                <AdminModulesPage mode="client" view="notifications" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <RequireAuthRoute>
                <AdminModulesPage mode="client" view="support" />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/support"
            element={
              <RequireAuthRoute>
                <AdminModulesPage mode="client" view="support" />
              </RequireAuthRoute>
            }
          />

          <Route path="*" element={<DefaultRedirect />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
