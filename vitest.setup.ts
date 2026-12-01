// Adds DOM matchers like toBeInTheDocument() to every test.
import '@testing-library/jest-dom/vitest'

// The plans are tested as they are when on; credits.test.ts covers OPEN.
import { OPEN } from './src/logic/credits.js';

OPEN.everyone = false;
