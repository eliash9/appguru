import React from 'react';
import ReactDOM from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import App from './App';
import AttendancePage from '@features/attendance/AttendancePage';
import GradesPage from '@features/grades/GradesPage';
import PlansPage from '@features/plans/PlansPage';
import RecapPage from '@features/recap/RecapPage';
import MasterPage from '@features/master/MasterPage';
import { seedInitialData } from './seed';
import './style.css';

seedInitialData();

const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <AttendancePage /> },
      { path: 'absen', element: <AttendancePage /> },
      { path: 'nilai', element: <GradesPage /> },
      { path: 'rpp', element: <PlansPage /> },
      { path: 'rekap', element: <RecapPage /> },
      { path: 'master', element: <MasterPage /> }
    ]
  }
]);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>
);
