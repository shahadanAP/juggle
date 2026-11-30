import { Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { SaveToast } from './components/SaveToast';
import { UpdateToast } from './components/UpdateToast';
import { SCREENS } from './components/nav/screens';
import { LoadingState } from './components/ui';
import { AppProvider } from './lib/appState';
import { Home } from './pages/Home';
import { NotFound } from './pages/NotFound';
import { Settings } from './pages/Settings';

// Home (and Settings, which is small) ship with the app; every other screen loads on demand and is
// fetched ahead of time (see components/nav/screens.ts).
const {
  start: Start,
  today: Today,
  week: Week,
  radar: Radar,
  progress: Progress,
  study: Study,
  lessons: Lessons,
  connect: Connect,
  import: ImportHub,
  'what-if': WhatIf,
  review: Review,
  pipeline: Pipeline,
  meet: Meet,
  rescue: Rescue,
  deadlines: Deadlines,
  courses: Courses,
  pricing: Pricing,
  cohort: Cohort,
  buddy: Buddy,
  more: More,
  privacy: Privacy,
} = SCREENS;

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
                {/* Exams are a view of Deadlines; the semester look-back is part of Progress. */}
                <Route path="/exams" element={<Navigate to="/deadlines?view=exams" replace />} />
                <Route path="/progress" element={<Progress />} />
                <Route path="/study" element={<Study />} />
                <Route path="/lessons" element={<Lessons />} />
                <Route path="/connect" element={<Connect />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/import" element={<ImportHub />} />
                <Route path="/import/:kind" element={<ImportHub />} />
                <Route path="/what-if" element={<WhatIf />} />
                <Route path="/review" element={<Review />} />
                <Route path="/retro" element={<Navigate to="/progress" replace />} />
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
          <SaveToast />
          <UpdateToast />
        </BrowserRouter>
      </AppProvider>
    </ErrorBoundary>
  );
}
