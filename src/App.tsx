import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { LoadingState } from './components/ui';
import { AppProvider } from './lib/appState';
import { Home } from './pages/Home';
import { NotFound } from './pages/NotFound';
import { Settings } from './pages/Settings';
import { Start } from './pages/Start';
import { Today } from './pages/Today';
import { Week } from './pages/Week';

// Later screens load on demand, so the first screen stays fast on a phone.
const ImportHub = lazy(() => import('./pages/ImportHub').then((m) => ({ default: m.ImportHub })));
const WhatIf = lazy(() => import('./pages/WhatIf').then((m) => ({ default: m.WhatIf })));
const Review = lazy(() => import('./pages/Review').then((m) => ({ default: m.Review })));
const Retro = lazy(() => import('./pages/Retro').then((m) => ({ default: m.Retro })));
const Pipeline = lazy(() => import('./pages/Pipeline').then((m) => ({ default: m.Pipeline })));
const Courses = lazy(() => import('./pages/Courses').then((m) => ({ default: m.Courses })));
const Pricing = lazy(() => import('./pages/Pricing').then((m) => ({ default: m.Pricing })));
const Cohort = lazy(() => import('./pages/Cohort').then((m) => ({ default: m.Cohort })));
const Buddy = lazy(() => import('./pages/Buddy').then((m) => ({ default: m.Buddy })));
const Radar = lazy(() => import('./pages/Radar').then((m) => ({ default: m.Radar })));
const Exams = lazy(() => import('./pages/Exams').then((m) => ({ default: m.Exams })));
const Deadlines = lazy(() => import('./pages/Deadlines').then((m) => ({ default: m.Deadlines })));
const Rescue = lazy(() => import('./pages/Rescue').then((m) => ({ default: m.Rescue })));
const Meet = lazy(() => import('./pages/Meet').then((m) => ({ default: m.Meet })));
const Progress = lazy(() => import('./pages/Progress').then((m) => ({ default: m.Progress })));
const Study = lazy(() => import('./pages/Study').then((m) => ({ default: m.Study })));
const Lessons = lazy(() => import('./pages/Lessons').then((m) => ({ default: m.Lessons })));
const Connect = lazy(() => import('./pages/Connect').then((m) => ({ default: m.Connect })));
const More = lazy(() => import('./pages/More').then((m) => ({ default: m.More })));
const Privacy = lazy(() => import('./pages/Privacy').then((m) => ({ default: m.Privacy })));

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <BrowserRouter>
          <Layout>
            <ErrorBoundary>
              <Suspense fallback={<LoadingState label="Loading…" />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/start" element={<Start />} />
                <Route path="/today" element={<Today />} />
                <Route path="/week" element={<Week />} />
                <Route path="/radar" element={<Radar />} />
                <Route path="/exams" element={<Exams />} />
                <Route path="/progress" element={<Progress />} />
                <Route path="/study" element={<Study />} />
                <Route path="/lessons" element={<Lessons />} />
                <Route path="/connect" element={<Connect />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/import" element={<ImportHub />} />
                <Route path="/import/:kind" element={<ImportHub />} />
                <Route path="/what-if" element={<WhatIf />} />
                <Route path="/review" element={<Review />} />
                <Route path="/retro" element={<Retro />} />
                <Route path="/pipeline" element={<Pipeline />} />
                <Route path="/meet" element={<Meet />} />
                <Route path="/rescue" element={<Rescue />} />
                <Route path="/deadlines" element={<Deadlines />} />
                {/* Grades now live in each course (marks, what's needed, the target check). */}
                <Route path="/grades" element={<Navigate to="/courses" replace />} />
                <Route path="/courses" element={<Courses />} />
                <Route path="/pricing" element={<Pricing />} />
                <Route path="/cohort/:id" element={<Cohort />} />
                <Route path="/buddy/:token" element={<Buddy />} />
                <Route path="/more" element={<More />} />
                <Route path="/privacy" element={<Privacy />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
              </Suspense>
            </ErrorBoundary>
          </Layout>
        </BrowserRouter>
      </AppProvider>
    </ErrorBoundary>
  );
}
