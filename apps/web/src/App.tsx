import { type RandomState, rollD6 } from "@rogues/engine";
import { useState } from "react";
import styles from "./App.module.css";

function roll2d6(state: RandomState): [dice: [number, number], next: RandomState] {
  const [first, afterFirst] = rollD6(state);
  const [second, next] = rollD6(afterFirst);
  return [[first, second], next];
}

export function App() {
  const [random, setRandom] = useState<RandomState>(() => Date.now() >>> 0);
  const [dice, setDice] = useState<[number, number] | null>(null);

  function onRoll() {
    const [rolled, next] = roll2d6(random);
    setDice(rolled);
    setRandom(next);
  }

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Rogues</h1>
      <p className={styles.dice}>
        {dice ? `${dice[0]} + ${dice[1]} = ${dice[0] + dice[1]}` : "2d6"}
      </p>
      <button type="button" className={styles.roll} onClick={onRoll}>
        Roll
      </button>
    </main>
  );
}
