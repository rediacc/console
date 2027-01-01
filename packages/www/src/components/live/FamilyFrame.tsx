/**
 * The run animation host, for the website: the same markup and rules as the package's RunAnimation (a figure
 * with the family's data attributes; static motion under reduced motion or once the run ended; the step
 * labeller in context), drawing one family component the caller hands it. RunAnimation itself is not imported
 * because its module builds `defaultFamilies` (all twelve families) and reads the contract's zod schemas at load,
 * weight a website island cannot carry (see replay-families.ts).
 */
import type { RunFrame } from '@rediacc/account-ui/run-animations/run-timeline';
import {
  humanizeStepName,
  StepLabelContext,
  type StepLabeler,
} from '@rediacc/account-ui/run-animations/step-label';
import { motionFor } from '@rediacc/account-ui/run-animations/theme';
import { useReducedMotion } from '@rediacc/account-ui/run-animations/useReducedMotion';
import { Component, type ReactNode, Suspense, useMemo } from 'react';
import type { ReplayFamily } from './family-replay-data';
import { familyComponent } from './replay-families';
import '@rediacc/account-ui/run-animations/animations.css';

export function isEnded(frame: RunFrame): boolean {
  return frame.status === 'succeeded' || frame.status === 'failed' || frame.status === 'cancelled';
}

/** A labeller from the catalog labels the page resolved; a step without one reads as its humanized name. */
export function useStepLabeler(labels: Readonly<Record<string, string>>): StepLabeler {
  return useMemo(() => (name: string) => labels[name] ?? humanizeStepName(name), [labels]);
}

/** A family whose chunk failed to load draws nothing, rather than taking the whole player down. */
class FamilyBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state: { failed: boolean } = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function FamilyFrame({
  family,
  frame,
  stepLabels,
  className,
}: {
  family: ReplayFamily;
  frame: RunFrame;
  stepLabels: Readonly<Record<string, string>>;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const motion = motionFor(reduced || isEnded(frame));
  const label = useStepLabeler(stepLabels);
  // Lazy in the browser for every family but the fork's (replay-families.ts); Suspense keeps the server markup while it loads.
  const Family = familyComponent(family);
  return (
    <figure
      data-testid="run-animation"
      data-family={family}
      data-destructive="false"
      data-motion={motion.static ? 'static' : 'animated'}
      data-tone={frame.status === 'failed' ? 'error' : 'normal'}
      className={
        className
          ? `flex items-center gap-3 rounded-md ${className}`
          : 'flex items-center gap-3 rounded-md'
      }
    >
      <StepLabelContext.Provider value={label}>
        <FamilyBoundary key={family}>
          <Suspense fallback={null}>
            <Family
              spec={{ family, destructive: false }}
              frame={frame}
              motion={motion}
              destructive={false}
            />
          </Suspense>
        </FamilyBoundary>
      </StepLabelContext.Provider>
    </figure>
  );
}
