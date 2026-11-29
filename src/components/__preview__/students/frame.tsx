// PREVIEW ONLY: the real screens, under the real app state, for one student at one moment.
// ?student=sam&at=2026-10-21T15:00 (Calgary time). Nothing is saved. Never imported by the app.
import { useEffect, useRef, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import '../../../index.css';
import { AppProvider, useApp } from '../../../lib/appState';
import { buildPlanSchedule } from '../../../lib/engine';
import { nowIso } from '../../../lib/format';
import { Courses } from '../../../pages/Courses';
import { Exams } from '../../../pages/Exams';
import { Grades } from '../../../pages/Grades';
import { Lessons } from '../../../pages/Lessons';
import { Home } from '../../../pages/Home';
import { ImportHub } from '../../../pages/ImportHub';
import { More } from '../../../pages/More';
import { NotFound } from '../../../pages/NotFound';
import { Meet } from '../../../pages/Meet';
import { Deadlines } from '../../../pages/Deadlines';
import { Rescue } from '../../../pages/Rescue';
import { Pipeline } from '../../../pages/Pipeline';
import { Pricing } from '../../../pages/Pricing';
import { Privacy } from '../../../pages/Privacy';
import { Progress } from '../../../pages/Progress';
import { Radar } from '../../../pages/Radar';
import { Retro } from '../../../pages/Retro';
import { Review } from '../../../pages/Review';
import { Settings } from '../../../pages/Settings';
import { Study } from '../../../pages/Study';
import { Today } from '../../../pages/Today';
import { Week } from '../../../pages/Week';
import { WhatIf } from '../../../pages/WhatIf';
import type { PlannerInput } from '../../../types';
import { Layout } from '../../Layout';
import { shiftClock } from './clock';
import { STUDENTS } from './students';

const params = new URLSearchParams(location.search);
const at = params.get('at');
if (at) shiftClock(at);
const input: PlannerInput = (STUDENTS.find((s) => s.id === params.get('student')) ?? STUDENTS[0]).input();

function Seed({ children }: { children: ReactNode }) {
  const app = useApp();
  const done = useRef(false);
  useEffect(() => {
    if (!app.ready || done.current) return;
    done.current = true;
    let schedule = null;
    try {
      // ?from= starts the plan earlier, so a past week has sessions to review.
      schedule = buildPlanSchedule(input, { from: params.get('from') ?? nowIso() });
    } catch (err) {
      console.error(err); // screens show their own state without a schedule
    }
    app.createPlan(input, schedule);
  }, [app]);
  return app.state ? children : <p style={{ padding: 16 }}>Loading…</p>;
}

createRoot(document.getElementById('root')!).render(
  <AppProvider>
    <MemoryRouter initialEntries={[params.get('page') ?? '/']}>
      <Seed>
        <Layout>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/today" element={<Today />} />
            <Route path="/radar" element={<Radar />} />
            <Route path="/exams" element={<Exams />} />
            <Route path="/lessons" element={<Lessons />} />
            <Route path="/meet" element={<Meet />} />
            <Route path="/rescue" element={<Rescue />} />
            <Route path="/deadlines" element={<Deadlines />} />
            <Route path="/progress" element={<Progress />} />
            <Route path="/week" element={<Week />} />
            <Route path="/study" element={<Study />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/import" element={<ImportHub />} />
            <Route path="/import/:kind" element={<ImportHub />} />
            <Route path="/what-if" element={<WhatIf />} />
            <Route path="/review" element={<Review />} />
            <Route path="/retro" element={<Retro />} />
            <Route path="/pipeline" element={<Pipeline />} />
            <Route path="/grades" element={<Grades />} />
            <Route path="/courses" element={<Courses />} />
            <Route path="/pricing" element={<Pricing />} />
            <Route path="/more" element={<More />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Layout>
      </Seed>
    </MemoryRouter>
  </AppProvider>,
);
