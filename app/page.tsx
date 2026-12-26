'use client';
import { Provider } from '../lib/store.tsx';
import { Shell } from '../components/Shell.tsx';
export default function Page() { return <Provider><Shell /></Provider>; }
