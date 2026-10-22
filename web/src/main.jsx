import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import './index.css';
import App from './App.jsx';
import { AuthProvider } from './lib/auth.jsx';

// Data router: cần cho useBlocker (cảnh báo rời màn khám khi chưa lưu). Định tuyến chi tiết nằm trong App.
const router = createBrowserRouter([
  { path: '*', element: <AuthProvider><App /></AuthProvider> },
]);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
