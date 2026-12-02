import { domAnimation, LazyMotion, m as Motion, useReducedMotion } from 'motion/react';

// A render-only effect. Consumers keep their existing component identity and request lifecycle.
export function MotionEntrance({ children, className = '', delay = 0 }) {
  const reduced = useReducedMotion();
  return (
    <LazyMotion features={domAnimation}>
      <Motion.div className={className} initial={reduced ? false : { opacity: 0.75, y: 5 }}
        animate={{ opacity: 1, y: 0 }} transition={{ duration: reduced ? 0 : 0.24, delay: reduced ? 0 : delay, ease: 'easeOut' }}>
        {children}
      </Motion.div>
    </LazyMotion>
  );
}
