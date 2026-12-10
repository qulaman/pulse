import { PulseSandbox } from "./PulseSandbox";

/**
 * /dev/pulse — the director's Пульс on a made-up company (dev only), with a remote for what happens
 * on it. Nothing here reads or writes the database: the voice pipeline is played by timers.
 */
export default function PulseSandboxPage() {
  return <PulseSandbox />;
}
