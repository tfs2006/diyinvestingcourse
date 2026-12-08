"use client";

import { useEffect, useState } from "react";
import { allLessons, totalLessons } from "./course-data";
import "./quest-game.css";

type Question = {
  lessonId: string;
  lessonTitle: string;
  question: string;
  choices: string[];
  answer: number;
  explanation: string;
};

type RoundItem = { question: Question; order: number[] };

type Stats = {
  xp: number;
  rounds: number;
  perfectRounds: number;
  bestStreak: number;
  dailyStreak: number;
  lastPlayed: string;
};

type Phase = "home" | "playing" | "result";

const ROUND_LENGTH = 5;
const STORAGE_KEY = "diy-investing-quest-v1";
const EMPTY_STATS: Stats = { xp: 0, rounds: 0, perfectRounds: 0, bestStreak: 0, dailyStreak: 0, lastPlayed: "" };

const questionPool: Question[] = allLessons.map((lesson) => ({
  lessonId: lesson.id,
  lessonTitle: lesson.title,
  question: lesson.quiz.question,
  choices: lesson.quiz.choices,
  answer: lesson.quiz.answer,
  explanation: lesson.quiz.explanation
}));

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function dayKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function levelFor(xp: number) {
  return Math.floor(xp / 100) + 1;
}

// Points grow with the combo, capped so a long streak stays readable.
function pointsFor(streakBefore: number) {
  return 10 + 5 * Math.min(streakBefore, 4);
}

function numberOr(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function loadStats(): Stats {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Stats> | null;
    if (!parsed) return EMPTY_STATS;
    return {
      xp: numberOr(parsed.xp),
      rounds: numberOr(parsed.rounds),
      perfectRounds: numberOr(parsed.perfectRounds),
      bestStreak: numberOr(parsed.bestStreak),
      dailyStreak: numberOr(parsed.dailyStreak),
      lastPlayed: typeof parsed.lastPlayed === "string" ? parsed.lastPlayed : ""
    };
  } catch {
    return EMPTY_STATS;
  }
}

function saveStats(stats: Stats) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Storage is blocked: the round still counts for this visit.
  }
}

export default function QuestGame() {
  const [stats, setStats] = useState<Stats>(EMPTY_STATS);
  const [phase, setPhase] = useState<Phase>("home");
  const [round, setRound] = useState<RoundItem[]>([]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);
  const [bestRoundStreak, setBestRoundStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [roundXp, setRoundXp] = useState(0);
  const [lastGain, setLastGain] = useState(0);
  const [missed, setMissed] = useState<Question[]>([]);
  const [levelUp, setLevelUp] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setStats(loadStats());
  }, []);

  const level = levelFor(stats.xp);
  const current = round[index] as RoundItem | undefined;
  const answered = picked !== null;
  const isCorrect = answered && current !== undefined && picked === current.question.answer;
  const headline = correctCount === ROUND_LENGTH
    ? "Flawless. Your instincts are getting sharper."
    : correctCount >= 3
      ? "Solid round. Review the misses and go again."
      : "Every miss is a lesson. Another round is the fastest way to learn.";
  const badges = [
    { label: "First round", earned: stats.rounds >= 1 },
    { label: "Combo x3", earned: stats.bestStreak >= 3 },
    { label: "Flawless round", earned: stats.perfectRounds >= 1 },
    { label: "Level 5", earned: level >= 5 },
    { label: "7-day streak", earned: stats.dailyStreak >= 7 }
  ];

  function startRound() {
    const items = shuffle(questionPool)
      .slice(0, ROUND_LENGTH)
      .map((question) => ({ question, order: shuffle(question.choices.map((_, i) => i)) }));
    setRound(items);
    setIndex(0);
    setPicked(null);
    setStreak(0);
    setBestRoundStreak(0);
    setCorrectCount(0);
    setRoundXp(0);
    setLastGain(0);
    setMissed([]);
    setLevelUp(false);
    setNotice("");
    setPhase("playing");
  }

  function choose(choice: number) {
    if (current === undefined || picked !== null) return;
    setPicked(choice);
    if (choice === current.question.answer) {
      const gained = pointsFor(streak);
      const nextStreak = streak + 1;
      setLastGain(gained);
      setStreak(nextStreak);
      setBestRoundStreak(Math.max(bestRoundStreak, nextStreak));
      setCorrectCount(correctCount + 1);
      setRoundXp(roundXp + gained);
    } else {
      setLastGain(0);
      setStreak(0);
      setMissed([...missed, current.question]);
    }
  }

  function finishRound() {
    const today = dayKey(new Date());
    const yesterday = dayKey(new Date(Date.now() - 86400000));
    const dailyStreak = stats.lastPlayed === today
      ? stats.dailyStreak
      : stats.lastPlayed === yesterday
        ? stats.dailyStreak + 1
        : 1;
    const updated: Stats = {
      xp: stats.xp + roundXp,
      rounds: stats.rounds + 1,
      perfectRounds: stats.perfectRounds + (correctCount === ROUND_LENGTH ? 1 : 0),
      bestStreak: Math.max(stats.bestStreak, bestRoundStreak),
      dailyStreak,
      lastPlayed: today
    };
    setLevelUp(levelFor(updated.xp) > levelFor(stats.xp));
    setStats(updated);
    saveStats(updated);
    setPhase("result");
  }

  function advance() {
    if (index + 1 < round.length) {
      setIndex(index + 1);
      setPicked(null);
      return;
    }
    finishRound();
  }

  async function shareScore() {
    const url = window.location.origin;
    const text = `I scored ${correctCount}/${ROUND_LENGTH} on the DIY Investing Quest: Level ${level}, ${stats.dailyStreak}-day streak. Can you beat it?`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "DIY Investing Quest", text, url });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setNotice("Score copied. Send it to someone who should be investing smarter.");
      }
    } catch {
      setNotice("Sharing was cancelled. Your score is still saved on this device.");
    }
  }

  return (
    <section className="quest-section" id="play" aria-labelledby="quest-heading">
      <div className="quest-hero">
        <div>
          <span className="eyebrow">THE INVESTING QUEST · 100% FREE</span>
          <h2 id="quest-heading">Level up your<br /><em>investing IQ.</em></h2>
          <p className="quest-lead">Quick questions from every lesson in the DIY Investing Course. Chain correct answers into combos, climb levels, keep your daily streak alive, and read the reasoning behind each answer.</p>
        </div>
        <div className="quest-stats" aria-label="Your progress">
          <div><span>Level</span><strong>{level}</strong></div>
          <div><span>XP</span><strong>{stats.xp}</strong><i className="quest-xp-bar"><b style={{ width: `${stats.xp % 100}%` }} /></i></div>
          <div><span>Day streak</span><strong>{stats.dailyStreak}</strong></div>
          <div><span>Best combo</span><strong>×{stats.bestStreak}</strong></div>
        </div>
      </div>

      <div className="quest-board">
        {phase === "home" && (
          <div className="quest-home">
            <p>Five questions, one at a time, drawn from all {totalLessons} lessons. Every answer comes with its explanation.</p>
            <button className="quest-primary quest-big" type="button" onClick={startRound}>Start a round</button>
            <p className="quest-fine">No account, no timer, no money involved. Progress is saved in this browser.</p>
          </div>
        )}

        {phase === "playing" && current && (
          <div className="quest-play">
            <div className="quest-progress" aria-hidden="true">
              {round.map((_, i) => <span key={i} className={i < index ? "is-done" : i === index ? "is-current" : ""} />)}
            </div>
            <div className="quest-meta">
              <span>Question {index + 1} of {ROUND_LENGTH}</span>
              <span>+{roundXp} XP this round</span>
              {streak > 1 && <span className="quest-combo">Combo ×{streak}</span>}
            </div>
            <div className="quest-card">
              <span className="quest-lesson-tag">{current.question.lessonTitle}</span>
              <h3>{current.question.question}</h3>
              <div className="quest-choices" role="group" aria-label="Answer choices">
                {current.order.map((choiceIndex, position) => {
                  const isAnswer = choiceIndex === current.question.answer;
                  const isSelected = picked === choiceIndex;
                  const state = !answered ? "" : isAnswer ? "is-correct" : isSelected ? "is-wrong" : "is-dim";
                  return (
                    <button key={choiceIndex} className={`quest-choice ${state}`} type="button" onClick={() => choose(choiceIndex)} disabled={answered} aria-pressed={isSelected}>
                      <span>{String.fromCharCode(65 + position)}</span>
                      <span>{current.question.choices[choiceIndex]}</span>
                    </button>
                  );
                })}
              </div>
              {answered && (
                <div className={`quest-feedback ${isCorrect ? "is-correct" : "is-wrong"}`} role="status">
                  <strong>{isCorrect ? `Correct! +${lastGain} XP` : "Not quite."}</strong>
                  <p>{current.question.explanation}</p>
                  <div className="quest-feedback-actions">
                    <a href={`/lessons/${current.question.lessonId}`}>Read the lesson</a>
                    <button className="quest-primary" type="button" onClick={advance}>{index + 1 < round.length ? "Next question" : "See results"}</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {phase === "result" && (
          <div className="quest-result">
            <span className="quest-kicker">ROUND COMPLETE</span>
            <div className="quest-score"><strong>{correctCount}</strong><span>/ {ROUND_LENGTH} correct</span></div>
            <p className="quest-headline">{headline}</p>
            <ul className="quest-result-stats">
              <li>+{roundXp} XP</li>
              <li>Best combo ×{bestRoundStreak}</li>
              <li>{stats.dailyStreak}-day streak</li>
            </ul>
            {levelUp && <p className="quest-levelup">Level up! You reached level {level}.</p>}
            {missed.length > 0 && (
              <div className="quest-review">
                <span>Review what you missed</span>
                {missed.map((item) => <a key={item.lessonId} href={`/lessons/${item.lessonId}`}>{item.lessonTitle} →</a>)}
              </div>
            )}
            <div className="quest-actions">
              <button className="quest-primary" type="button" onClick={startRound}>Play another round</button>
              <button className="quest-secondary" type="button" onClick={shareScore}>Share my score</button>
            </div>
            <p className="quest-notice" role="status">{notice}</p>
          </div>
        )}
      </div>

      <div className="quest-badges" aria-label="Badges">
        {badges.map((badge) => <span key={badge.label} className={badge.earned ? "is-earned" : ""}>{badge.label}</span>)}
      </div>
    </section>
  );
}
