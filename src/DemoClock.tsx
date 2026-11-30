import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { DEMO_NOW } from './fixtures';

const demoStart = Date.parse(DEMO_NOW);
const DemoClockContext = createContext(demoStart);

export function DemoClock({ children }: { children: ReactNode }) {
  const [now, setNow] = useState(demoStart);
  useEffect(() => {
    const started = Date.now();
    const update = () => setNow(demoStart + Math.max(0, Date.now() - started));
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);
  return <DemoClockContext.Provider value={now}>{children}</DemoClockContext.Provider>;
}

export function useInboxNow(source: 'demo' | 'gmail' = 'demo') {
  const demo = useContext(DemoClockContext);
  return source === 'demo' ? demo : Date.now();
}
