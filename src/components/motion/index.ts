// Motion pieces shared by every screen. Each one respects reduced motion and never hides content
// when JavaScript or IntersectionObserver is missing.
export { Reveal, type RevealProps } from './Reveal';
export { CountUp } from './CountUp';
export { Celebrate } from './Celebrate';
export { Highlight } from './Highlight';
export { SplitText } from './SplitText';
export { SmoothScroll, scrollToTarget } from './SmoothScroll';
export { useInView, prefersReducedMotion, useReducedMotionSafe } from './useInView';
