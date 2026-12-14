import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import PublicLayout from '../layouts/PublicLayout.jsx';
import StaffLayout from '../layouts/StaffLayout.jsx';
import ProtectedRoute from './ProtectedRoute.jsx';
import { Spinner } from '../components/ui.jsx';

const Home = lazy(() => import('../pages/Home.jsx'));
const ReportAccident = lazy(() => import('../pages/ReportAccident.jsx'));
const ReportConfirmation = lazy(() => import('../pages/ReportConfirmation.jsx'));
const TrackIncident = lazy(() => import('../pages/TrackIncident.jsx'));
const About = lazy(() => import('../pages/About.jsx'));
const Login = lazy(() => import('../pages/Login.jsx'));
const NotFound = lazy(() => import('../pages/NotFound.jsx'));
const Account = lazy(() => import('../pages/Account.jsx'));

const ResponderDashboard = lazy(() => import('../pages/responder/ResponderDashboard.jsx'));
const ResponderNotifications = lazy(() => import('../pages/responder/ResponderNotifications.jsx'));
const IncidentList = lazy(() => import('../pages/IncidentList.jsx'));
const IncidentDetail = lazy(() => import('../pages/IncidentDetail.jsx'));
const IncidentMapPage = lazy(() => import('../pages/IncidentMapPage.jsx'));

const AdminDashboard = lazy(() => import('../pages/admin/AdminDashboard.jsx'));
const AdminUsers = lazy(() => import('../pages/admin/AdminUsers.jsx'));
const AdminContacts = lazy(() => import('../pages/admin/AdminContacts.jsx'));
const AdminNotifications = lazy(() => import('../pages/admin/AdminNotifications.jsx'));
const AdminAuditLogs = lazy(() => import('../pages/admin/AdminAuditLogs.jsx'));
const AdminReports = lazy(() => import('../pages/admin/AdminReports.jsx'));
const AdminSettings = lazy(() => import('../pages/admin/AdminSettings.jsx'));
const AdminEvaluation = lazy(() => import('../pages/admin/AdminEvaluation.jsx'));

export default function AppRoutes() {
  return (
    <Suspense fallback={<Spinner className="min-h-[50vh]" />}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="report" element={<ReportAccident />} />
          <Route path="report/confirmation" element={<ReportConfirmation />} />
          <Route path="track" element={<TrackIncident />} />
          <Route path="track/:reference" element={<TrackIncident />} />
          <Route path="about" element={<About />} />
          <Route path="login" element={<Login />} />
        </Route>

        <Route element={<ProtectedRoute roles={['responder']} />}>
          <Route path="responder" element={<StaffLayout />}>
            <Route index element={<ResponderDashboard />} />
            <Route path="notifications" element={<ResponderNotifications />} />
            <Route path="incidents" element={<IncidentList scope="responder" />} />
            <Route path="incidents/:id" element={<IncidentDetail scope="responder" />} />
            <Route path="map" element={<IncidentMapPage scope="responder" />} />
            <Route path="account" element={<Account />} />
          </Route>
        </Route>

        <Route element={<ProtectedRoute roles={['admin']} />}>
          <Route path="admin" element={<StaffLayout />}>
            <Route index element={<AdminDashboard />} />
            <Route path="incidents" element={<IncidentList scope="admin" />} />
            <Route path="incidents/:id" element={<IncidentDetail scope="admin" />} />
            <Route path="map" element={<IncidentMapPage scope="admin" />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="contacts" element={<AdminContacts />} />
            <Route path="notifications" element={<AdminNotifications />} />
            <Route path="audit-logs" element={<AdminAuditLogs />} />
            <Route path="reports" element={<AdminReports />} />
            <Route path="evaluation" element={<AdminEvaluation />} />
            <Route path="settings" element={<AdminSettings />} />
            <Route path="account" element={<Account />} />
          </Route>
        </Route>

        <Route element={<PublicLayout />}>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
