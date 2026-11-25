import { PricingScreen } from '../components/pricing/PricingScreen';
import { LoadingState } from '../components/ui';
import { useApp } from '../lib/appState';

/** `/pricing`. Works signed out, in the demo and signed in. */
export function Pricing() {
  const { ready } = useApp();
  if (!ready) return <LoadingState label="Loading pricing…" rows={3} />;
  return <PricingScreen />;
}
