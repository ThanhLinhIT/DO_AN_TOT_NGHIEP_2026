import { lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { HOME_BY_ROLE, useAuth } from './lib/auth.jsx';
import { NotFound, Shell } from './layout/Shell.jsx';
import LoginPage from './pages/LoginPage.jsx';
const CheckinPage = lazy(() => import('./pages/reception/CheckinPage.jsx'));
const RegisterPage = lazy(() => import('./pages/reception/RegisterPage.jsx'));
const QueuePage = lazy(() => import('./pages/doctor/QueuePage.jsx'));
const ExamPage = lazy(() => import('./pages/doctor/ExamPage.jsx'));
const ClsWorklistPage = lazy(() => import('./pages/cls/WorklistPage.jsx'));
const AccountsPage = lazy(() => import('./pages/admin/AccountsPage.jsx'));
const SpecialtiesPage = lazy(() => import('./pages/admin/MasterDataPages.jsx').then((m) => ({ default: m.SpecialtiesPage })));
const DoctorsPage = lazy(() => import('./pages/admin/MasterDataPages.jsx').then((m) => ({ default: m.DoctorsPage })));
const ClsServicesPage = lazy(() => import('./pages/admin/MasterDataPages.jsx').then((m) => ({ default: m.ClsServicesPage })));
const ShiftsPage = lazy(() => import('./pages/admin/ShiftsPage.jsx'));
const TransferPage = lazy(() => import('./pages/admin/TransferPage.jsx'));
const PatientsPage = lazy(() => import('./pages/patients/PatientsPage.jsx'));
const ConfigPage = lazy(() => import('./pages/admin/ConfigPage.jsx'));
const DisplayPage = lazy(() => import('./pages/display/DisplayPage.jsx'));

function Splash() {
  return (
    <div className="flex h-screen items-center justify-center gap-2.5 text-sm text-ink-2">
      <span className="inline-block size-4 animate-spin rounded-full border-2 border-primary border-r-transparent" />Đang tải…
    </div>
  );
}

/** Chặn truy cập trái vai trò: chuyển về trang chủ của vai trò hiện tại. */
function RequireRole({ roles, children }) {
  const { user } = useAuth();
  if (!roles.includes(user.role)) return <Navigate to={HOME_BY_ROLE[user.role] || '/login'} replace />;
  return children;
}

export default function App() {
  const { user } = useAuth();
  if (user === undefined) return <Splash />;
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  const staff = ['Reception', 'Admin'];
  return (
    <Routes>
      {/* Màn hình gọi số ở sảnh: toàn màn hình, không có thanh điều hướng */}
      <Route path="/display" element={<RequireRole roles={staff}><DisplayPage /></RequireRole>} />
      <Route element={<Shell />}>
        <Route path="/reception/checkin" element={<RequireRole roles={staff}><CheckinPage /></RequireRole>} />
        <Route path="/reception/register" element={<RequireRole roles={staff}><RegisterPage /></RequireRole>} />

        <Route path="/patients" element={<RequireRole roles={['Reception', 'Doctor', 'Admin']}><PatientsPage /></RequireRole>} />

        <Route path="/doctor/queue" element={<RequireRole roles={['Doctor']}><QueuePage /></RequireRole>} />
        <Route path="/doctor/visits/:id" element={<RequireRole roles={['Doctor']}><ExamPage /></RequireRole>} />

        <Route path="/cls/worklist" element={<RequireRole roles={['ClsTech']}><ClsWorklistPage /></RequireRole>} />

        <Route path="/admin/accounts" element={<RequireRole roles={['Admin']}><AccountsPage /></RequireRole>} />
        <Route path="/admin/specialties" element={<RequireRole roles={['Admin']}><SpecialtiesPage /></RequireRole>} />
        <Route path="/admin/doctors" element={<RequireRole roles={['Admin']}><DoctorsPage /></RequireRole>} />
        <Route path="/admin/cls-services" element={<RequireRole roles={['Admin']}><ClsServicesPage /></RequireRole>} />
        <Route path="/admin/shifts" element={<RequireRole roles={['Admin']}><ShiftsPage /></RequireRole>} />
        <Route path="/admin/transfer" element={<RequireRole roles={['Admin']}><TransferPage /></RequireRole>} />
        <Route path="/admin/config" element={<RequireRole roles={['Admin']}><ConfigPage /></RequireRole>} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route path="/" element={<Navigate to={HOME_BY_ROLE[user.role] || '/login'} replace />} />
      <Route path="/login" element={<Navigate to={HOME_BY_ROLE[user.role] || '/login'} replace />} />
    </Routes>
  );
}
