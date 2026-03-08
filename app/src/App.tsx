import { useState, useEffect, useRef, useCallback } from 'react';
import './App.css';

// Test types
type TestType = 'reflex' | 'color' | 'math' | 'memory';
type Phase = 'menu' | 'instructions' | 'waiting' | 'active' | 'result' | 'summary';

interface TestResult {
  type: TestType;
  times: number[]; // ms
  avgTime: number;
  minTime: number;
}

interface TestConfig {
  id: TestType;
  label: string;
  icon: string;
  category: 'reflex' | 'thought';
  desc: string;
  trials: number;
}

const TESTS: TestConfig[] = [
  { id: 'reflex',  label: '純粋反射',      icon: '⚡', category: 'reflex', desc: '画面が緑になったら即タップ！純粋な反射神経を測定します。', trials: 8 },
  { id: 'color',   label: '色識別',        icon: '🎨', category: 'thought', desc: '「赤」「青」「緑」のテキストが表示されます。テキストの意味（文字）ではなく、フォントの色と一致するボタンを押してください。', trials: 8 },
  { id: 'math',    label: '暗算反応',      icon: '🧮', category: 'thought', desc: '計算式が表示されます。答えが合っていれば「○」、間違っていれば「×」を押してください。', trials: 8 },
  { id: 'memory',  label: '記憶想起',      icon: '🧠', category: 'thought', desc: '数字が一瞬表示されます。その後、下のキーパッドで同じ数字を入力してください。', trials: 6 },
];

// Math problem generator
function genMathProblem(): { expr: string; answer: number; display: string; isCorrect: boolean } {
  const ops = ['+', '-', '×'] as const;
  const op = ops[Math.floor(Math.random() * ops.length)];
  let a = Math.floor(Math.random() * 9) + 1;
  let b = Math.floor(Math.random() * 9) + 1;
  let correctAnswer: number;
  if (op === '+') correctAnswer = a + b;
  else if (op === '-') { if (a < b) [a, b] = [b, a]; correctAnswer = a - b; }
  else correctAnswer = a * b;

  // Show a possibly wrong answer
  const showWrong = Math.random() < 0.5;
  const shownAnswer = showWrong ? correctAnswer + (Math.random() < 0.5 ? 1 : -1) * (Math.floor(Math.random() * 3) + 1) : correctAnswer;
  return {
    expr: `${a} ${op} ${b}`,
    answer: correctAnswer,
    display: `${a} ${op} ${b} = ${shownAnswer}`,
    isCorrect: shownAnswer === correctAnswer,
  };
}

// Color stroop generator
const COLORS = ['赤', '青', '緑', '黄'] as const;
const COLOR_VALS: Record<string, string> = { 赤: '#ef4444', 青: '#3b82f6', 緑: '#22c55e', 黄: '#eab308' };
function genStroopItem() {
  const word = COLORS[Math.floor(Math.random() * COLORS.length)];
  const colors = COLORS.filter(c => c !== word);
  // 50% chance of matching
  const fontColor = Math.random() < 0.5 ? word : colors[Math.floor(Math.random() * colors.length)];
  return { word, fontColor };
}

export default function App() {
  const [phase, setPhase] = useState<Phase>('menu');
  const [currentTestIdx, setCurrentTestIdx] = useState(0);
  const [trialIdx, setTrialIdx] = useState(0);
  const [results, setResults] = useState<TestResult[]>([]);
  const [trialTimes, setTrialTimes] = useState<number[]>([]);

  // Active stimulus state
  const [showStimulus, setShowStimulus] = useState(false);
  const [stimulusData, setStimulusData] = useState<{
    type: TestType;
    stroop?: { word: string; fontColor: string };
    math?: ReturnType<typeof genMathProblem>;
    memDigits?: number[];
    memPhase?: 'show' | 'input';
    memInput?: number[];
  } | null>(null);
  const [tooEarly, setTooEarly] = useState(false);
  const [trialResult, setTrialResult] = useState<{ correct: boolean; time: number } | null>(null);

  const startTimeRef = useRef<number>(0);
  const waitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const memTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentTest = TESTS[currentTestIdx];

  const clearTimers = useCallback(() => {
    if (waitTimerRef.current) clearTimeout(waitTimerRef.current);
    if (memTimerRef.current) clearTimeout(memTimerRef.current);
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const startTrial = useCallback(() => {
    setTooEarly(false);
    setTrialResult(null);
    setShowStimulus(false);

    if (currentTest.id === 'reflex') {
      setPhase('waiting');
      const delay = 1500 + Math.random() * 2500;
      waitTimerRef.current = setTimeout(() => {
        setShowStimulus(true);
        startTimeRef.current = performance.now();
        setPhase('active');
      }, delay);

    } else if (currentTest.id === 'color') {
      const item = genStroopItem();
      setStimulusData({ type: 'color', stroop: item });
      setShowStimulus(true);
      startTimeRef.current = performance.now();
      setPhase('active');

    } else if (currentTest.id === 'math') {
      const prob = genMathProblem();
      setStimulusData({ type: 'math', math: prob });
      setShowStimulus(true);
      startTimeRef.current = performance.now();
      setPhase('active');

    } else if (currentTest.id === 'memory') {
      const len = 3 + Math.floor(trialIdx / 2);
      const digits = Array.from({ length: len }, () => Math.floor(Math.random() * 10));
      setStimulusData({ type: 'memory', memDigits: digits, memPhase: 'show', memInput: [] });
      setShowStimulus(true);
      setPhase('active');
      startTimeRef.current = performance.now();
      memTimerRef.current = setTimeout(() => {
        setStimulusData(prev => prev ? { ...prev, memPhase: 'input' } : null);
      }, 1200 + len * 300);
    }
  }, [currentTest.id, trialIdx]);

  const recordTime = useCallback((time: number, correct = true) => {
    const validTime = correct ? time : 9999;
    setTrialResult({ correct, time });
    const newTimes = [...trialTimes, validTime];
    setTrialTimes(newTimes);

    const nextTrial = trialIdx + 1;
    if (nextTrial >= currentTest.trials) {
      // Finish this test
      const validOnes = newTimes.filter(t => t < 9000);
      const avg = validOnes.length > 0 ? validOnes.reduce((a, b) => a + b, 0) / validOnes.length : 0;
      const min = validOnes.length > 0 ? Math.min(...validOnes) : 0;
      const result: TestResult = {
        type: currentTest.id,
        times: newTimes,
        avgTime: Math.round(avg),
        minTime: Math.round(min),
      };
      setResults(prev => [...prev, result]);

      setTimeout(() => {
        if (currentTestIdx + 1 >= TESTS.length) {
          setPhase('summary');
        } else {
          setPhase('result');
        }
      }, 1200);
    } else {
      setTrialIdx(nextTrial);
      setTimeout(() => {
        setShowStimulus(false);
        setStimulusData(null);
        startTrial();
      }, 1200);
    }
  }, [trialTimes, trialIdx, currentTest, currentTestIdx, startTrial]);

  // Handlers
  const handleReflexClick = useCallback(() => {
    if (phase === 'waiting') {
      clearTimers();
      setTooEarly(true);
      setShowStimulus(false);
      setTimeout(() => startTrial(), 1500);
      return;
    }
    if (phase !== 'active' || currentTest.id !== 'reflex') return;
    const t = Math.round(performance.now() - startTimeRef.current);
    setShowStimulus(false);
    recordTime(t, true);
  }, [phase, currentTest.id, clearTimers, startTrial, recordTime]);

  const handleStroopClick = useCallback((color: string) => {
    if (phase !== 'active' || !stimulusData?.stroop) return;
    const t = Math.round(performance.now() - startTimeRef.current);
    const correct = color === stimulusData.stroop.fontColor;
    setShowStimulus(false);
    recordTime(t, correct);
  }, [phase, stimulusData, recordTime]);

  const handleMathClick = useCallback((answer: boolean) => {
    if (phase !== 'active' || !stimulusData?.math) return;
    const t = Math.round(performance.now() - startTimeRef.current);
    const correct = answer === stimulusData.math.isCorrect;
    setShowStimulus(false);
    recordTime(t, correct);
  }, [phase, stimulusData, recordTime]);

  const handleMemInput = useCallback((digit: number) => {
    if (phase !== 'active' || stimulusData?.memPhase !== 'input') return;
    const newInput = [...(stimulusData.memInput ?? []), digit];
    const targetLen = stimulusData.memDigits?.length ?? 3;
    setStimulusData(prev => prev ? { ...prev, memInput: newInput } : null);
    if (newInput.length >= targetLen) {
      const t = Math.round(performance.now() - startTimeRef.current);
      const correct = newInput.every((d, i) => d === stimulusData.memDigits![i]);
      setTimeout(() => {
        setShowStimulus(false);
        recordTime(t, correct);
      }, 300);
    }
  }, [phase, stimulusData, recordTime]);

  const startTest = useCallback((idx: number) => {
    setCurrentTestIdx(idx);
    setTrialIdx(0);
    setTrialTimes([]);
    setTrialResult(null);
    setTooEarly(false);
    setShowStimulus(false);
    setStimulusData(null);
    setPhase('instructions');
  }, []);

  const beginTest = useCallback(() => {
    setPhase('waiting');
    setTimeout(() => startTrial(), 500);
  }, [startTrial]);

  const nextTest = useCallback(() => {
    const nextIdx = currentTestIdx + 1;
    setCurrentTestIdx(nextIdx);
    setTrialIdx(0);
    setTrialTimes([]);
    setTrialResult(null);
    setTooEarly(false);
    setShowStimulus(false);
    setStimulusData(null);
    setPhase('instructions');
  }, [currentTestIdx]);

  const resetAll = useCallback(() => {
    clearTimers();
    setPhase('menu');
    setCurrentTestIdx(0);
    setTrialIdx(0);
    setTrialTimes([]);
    setResults([]);
    setTrialResult(null);
    setTooEarly(false);
    setShowStimulus(false);
    setStimulusData(null);
  }, [clearTimers]);

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-inner">
          <h1 className="header-title">⚡ 反射 <span className="vs">vs</span> 思考 🧠</h1>
          <p className="header-sub">脳の処理速度を4種類のテストで多角的に測定</p>
        </div>
      </header>

      <main className="main">
        {phase === 'menu' && (
          <MenuScreen tests={TESTS} completedTests={results.map(r => r.type)} onStart={startTest} />
        )}
        {phase === 'instructions' && (
          <InstructionsScreen test={currentTest} onBegin={beginTest} />
        )}
        {(phase === 'waiting' || phase === 'active') && (
          <ActiveScreen
            test={currentTest}
            trialIdx={trialIdx}
            phase={phase}
            showStimulus={showStimulus}
            stimulusData={stimulusData}
            tooEarly={tooEarly}
            trialResult={trialResult}
            onReflexClick={handleReflexClick}
            onStroopClick={handleStroopClick}
            onMathClick={handleMathClick}
            onMemInput={handleMemInput}
          />
        )}
        {phase === 'result' && (
          <ResultScreen
            result={results[results.length - 1]}
            nextTest={TESTS[currentTestIdx + 1]}
            onNext={nextTest}
          />
        )}
        {phase === 'summary' && (
          <SummaryScreen results={results} onReset={resetAll} />
        )}
      </main>
    </div>
  );
}

/* ──── Menu ──── */
function MenuScreen({ tests, completedTests, onStart }: {
  tests: TestConfig[];
  completedTests: TestType[];
  onStart: (idx: number) => void;
}) {
  return (
    <div className="screen menu-screen">
      <div className="menu-intro">
        <p>「ただ速く押す」と「考えてから押す」、あなたはどちらが得意？<br />
        4種類のテストで脳の処理特性を分析します。</p>
      </div>
      <div className="test-cards">
        {tests.map((t, i) => (
          <button
            key={t.id}
            className={`test-card ${t.category} ${completedTests.includes(t.id) ? 'done' : ''}`}
            onClick={() => onStart(i)}
          >
            <div className="test-card-icon">{t.icon}</div>
            <div className="test-card-body">
              <div className="test-card-label">{t.label}</div>
              <div className="test-card-category">{t.category === 'reflex' ? '⚡ 反射系' : '🧠 思考系'}</div>
            </div>
            {completedTests.includes(t.id) && <div className="done-badge">✓</div>}
          </button>
        ))}
      </div>
      {completedTests.length === tests.length && (
        <p className="all-done">全テスト完了！「記憶想起」からサマリーを確認できます。</p>
      )}
    </div>
  );
}

/* ──── Instructions ──── */
function InstructionsScreen({ test, onBegin }: { test: TestConfig; onBegin: () => void }) {
  return (
    <div className="screen instructions-screen">
      <div className="instructions-icon">{test.icon}</div>
      <h2 className="instructions-title">{test.label}</h2>
      <p className="instructions-desc">{test.desc}</p>
      <div className="instructions-meta">
        <span>🔁 {test.trials}回 測定</span>
        <span>{test.category === 'reflex' ? '⚡ 反射系' : '🧠 思考系'}</span>
      </div>
      <button className="begin-btn" onClick={onBegin}>テスト開始</button>
    </div>
  );
}

/* ──── Active test screen ──── */
function ActiveScreen({
  test, trialIdx, phase, showStimulus, stimulusData, tooEarly, trialResult,
  onReflexClick, onStroopClick, onMathClick, onMemInput,
}: {
  test: TestConfig;
  trialIdx: number;
  phase: Phase;
  showStimulus: boolean;
  stimulusData: {
    type: TestType;
    stroop?: { word: string; fontColor: string };
    math?: ReturnType<typeof genMathProblem>;
    memDigits?: number[];
    memPhase?: 'show' | 'input';
    memInput?: number[];
  } | null;
  tooEarly: boolean;
  trialResult: { correct: boolean; time: number } | null;
  onReflexClick: () => void;
  onStroopClick: (c: string) => void;
  onMathClick: (a: boolean) => void;
  onMemInput: (d: number) => void;
}) {
  return (
    <div className="screen active-screen">
      <div className="trial-progress">
        <div className="trial-label">{trialIdx + 1} / {test.trials}</div>
        <div className="trial-bar">
          {Array.from({ length: test.trials }, (_, i) => (
            <div key={i} className={`trial-pip ${i < trialIdx ? 'done' : i === trialIdx ? 'current' : ''}`} />
          ))}
        </div>
      </div>

      {test.id === 'reflex' && (
        <ReflexStimulus
          phase={phase}
          showGreen={showStimulus}
          tooEarly={tooEarly}
          trialResult={trialResult}
          onClick={onReflexClick}
        />
      )}

      {test.id === 'color' && stimulusData?.stroop && (
        <StroopStimulus
          stroop={stimulusData.stroop}
          trialResult={trialResult}
          onClick={onStroopClick}
        />
      )}

      {test.id === 'math' && stimulusData?.math && (
        <MathStimulus
          problem={stimulusData.math}
          trialResult={trialResult}
          onClick={onMathClick}
        />
      )}

      {test.id === 'memory' && stimulusData && (
        <MemoryStimulus
          digits={stimulusData.memDigits ?? []}
          memPhase={stimulusData.memPhase ?? 'show'}
          memInput={stimulusData.memInput ?? []}
          trialResult={trialResult}
          onClick={onMemInput}
        />
      )}
    </div>
  );
}

/* ──── Stimulus components ──── */
function ReflexStimulus({ phase, showGreen, tooEarly, trialResult, onClick }: {
  phase: Phase; showGreen: boolean; tooEarly: boolean;
  trialResult: { correct: boolean; time: number } | null;
  onClick: () => void;
}) {
  return (
    <div
      className={`reflex-zone ${showGreen ? 'green' : phase === 'waiting' ? 'waiting' : ''}`}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={e => e.key === ' ' && onClick()}
      aria-label="反射テストエリア"
    >
      {tooEarly && <div className="reflex-msg too-early">早すぎ！<br/>緑になるまで待って</div>}
      {!tooEarly && !trialResult && phase === 'waiting' && <div className="reflex-msg">…待機中…</div>}
      {!tooEarly && !trialResult && showGreen && <div className="reflex-msg">今すぐタップ！</div>}
      {trialResult && <div className="reflex-msg">{trialResult.time}ms</div>}
    </div>
  );
}

function StroopStimulus({ stroop, trialResult, onClick }: {
  stroop: { word: string; fontColor: string };
  trialResult: { correct: boolean; time: number } | null;
  onClick: (c: string) => void;
}) {
  return (
    <div className="stroop-zone">
      <div className="stroop-instruction">フォントの色と一致するボタンを押して！</div>
      <div className="stroop-word" style={{ color: COLOR_VALS[stroop.fontColor] }}>
        {stroop.word}
      </div>
      {trialResult ? (
        <div className={`result-flash ${trialResult.correct ? 'correct' : 'wrong'}`}>
          {trialResult.correct ? `✓ 正解 ${trialResult.time}ms` : `✗ 不正解 ${trialResult.time}ms`}
        </div>
      ) : (
        <div className="color-btns">
          {COLORS.map(c => (
            <button key={c} className="color-btn" style={{ backgroundColor: COLOR_VALS[c], color: '#fff' }} onClick={() => onClick(c)}>{c}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function MathStimulus({ problem, trialResult, onClick }: {
  problem: ReturnType<typeof genMathProblem>;
  trialResult: { correct: boolean; time: number } | null;
  onClick: (a: boolean) => void;
}) {
  return (
    <div className="math-zone">
      <div className="math-instruction">式は正しい？</div>
      <div className="math-display">{problem.display}</div>
      {trialResult ? (
        <div className={`result-flash ${trialResult.correct ? 'correct' : 'wrong'}`}>
          {trialResult.correct ? `✓ 正解 ${trialResult.time}ms` : `✗ 不正解 ${trialResult.time}ms`}
        </div>
      ) : (
        <div className="math-btns">
          <button className="math-btn correct-btn" onClick={() => onClick(true)}>○ 正しい</button>
          <button className="math-btn wrong-btn" onClick={() => onClick(false)}>× 間違い</button>
        </div>
      )}
    </div>
  );
}

function MemoryStimulus({ digits, memPhase, memInput, trialResult, onClick }: {
  digits: number[];
  memPhase: 'show' | 'input';
  memInput: number[];
  trialResult: { correct: boolean; time: number } | null;
  onClick: (d: number) => void;
}) {
  return (
    <div className="memory-zone">
      {memPhase === 'show' && (
        <>
          <div className="memory-instruction">数字を覚えて！</div>
          <div className="memory-digits">
            {digits.map((d, i) => <span key={i} className="memory-digit">{d}</span>)}
          </div>
        </>
      )}
      {memPhase === 'input' && !trialResult && (
        <>
          <div className="memory-instruction">入力してください ({digits.length}桁)</div>
          <div className="memory-input-display">
            {Array.from({ length: digits.length }, (_, i) => (
              <span key={i} className={`memory-input-slot ${i < memInput.length ? 'filled' : ''}`}>
                {memInput[i] ?? '＿'}
              </span>
            ))}
          </div>
          <div className="numpad">
            {[1,2,3,4,5,6,7,8,9,0].map(d => (
              <button key={d} className="numpad-btn" onClick={() => onClick(d)}>{d}</button>
            ))}
          </div>
        </>
      )}
      {trialResult && (
        <div className={`result-flash ${trialResult.correct ? 'correct' : 'wrong'}`}>
          {trialResult.correct ? `✓ 正解！ ${trialResult.time}ms` : `✗ 不正解 (${digits.join('')})`}
        </div>
      )}
    </div>
  );
}

/* ──── Result per test ──── */
function ResultScreen({ result, nextTest, onNext }: {
  result: TestResult;
  nextTest: TestConfig | undefined;
  onNext: () => void;
}) {
  const cfg = TESTS.find(t => t.id === result.type)!;
  const valid = result.times.filter(t => t < 9000);
  return (
    <div className="screen result-screen">
      <div className="result-icon">{cfg.icon}</div>
      <h2 className="result-title">{cfg.label} — 結果</h2>
      <div className="result-stats">
        <div className="result-stat">
          <div className="result-stat-val">{result.avgTime}<span>ms</span></div>
          <div className="result-stat-lbl">平均反応時間</div>
        </div>
        <div className="result-stat">
          <div className="result-stat-val">{result.minTime}<span>ms</span></div>
          <div className="result-stat-lbl">最速記録</div>
        </div>
        <div className="result-stat">
          <div className="result-stat-val">{valid.length}<span>/{result.times.length}</span></div>
          <div className="result-stat-lbl">正解数</div>
        </div>
      </div>
      <div className="trial-bars">
        {result.times.map((t, i) => (
          <div key={i} className="trial-bar-item">
            <span className="trial-bar-n">{i + 1}</span>
            <div className="trial-bar-outer">
              <div
                className="trial-bar-fill"
                style={{ width: `${Math.min(100, (t < 9000 ? t : result.avgTime) / 12)}%` }}
              />
            </div>
            <span className="trial-bar-ms">{t < 9000 ? `${t}ms` : '誤'}</span>
          </div>
        ))}
      </div>
      {nextTest && (
        <button className="next-btn" onClick={onNext}>次のテスト: {nextTest.icon} {nextTest.label} →</button>
      )}
    </div>
  );
}

/* ──── Summary ──── */
function SummaryScreen({ results, onReset }: { results: TestResult[]; onReset: () => void }) {
  const reflexResults = results.filter(r => TESTS.find(t => t.id === r.type)?.category === 'reflex');
  const thoughtResults = results.filter(r => TESTS.find(t => t.id === r.type)?.category === 'thought');
  const reflexAvg = reflexResults.length > 0 ? Math.round(reflexResults.reduce((s, r) => s + r.avgTime, 0) / reflexResults.length) : 0;
  const thoughtAvg = thoughtResults.length > 0 ? Math.round(thoughtResults.reduce((s, r) => s + r.avgTime, 0) / thoughtResults.length) : 0;
  const overhead = thoughtResults.length > 0 && reflexResults.length > 0 ? thoughtAvg - reflexAvg : 0;

  const reflexType = overhead < 50 ? '思考が速い型' : reflexAvg < 200 ? '反射が速い型' : '均衡型';

  return (
    <div className="screen summary-screen">
      <h2 className="summary-title">脳内プロファイル</h2>

      <div className="profile-type">{reflexType}</div>
      <div className="overhead-display">
        <div className="overhead-label">思考のオーバーヘッド</div>
        <div className="overhead-val">+{overhead}ms</div>
        <div className="overhead-desc">反射から思考への変換コスト</div>
      </div>

      <div className="summary-bars">
        <div className="summary-bar-row">
          <span className="summary-bar-label">⚡ 反射系</span>
          <div className="summary-bar-outer">
            <div className="summary-bar-fill reflex-fill" style={{ width: `${Math.min(100, reflexAvg / 8)}%` }} />
          </div>
          <span className="summary-bar-ms">{reflexAvg}ms</span>
        </div>
        <div className="summary-bar-row">
          <span className="summary-bar-label">🧠 思考系</span>
          <div className="summary-bar-outer">
            <div className="summary-bar-fill thought-fill" style={{ width: `${Math.min(100, thoughtAvg / 8)}%` }} />
          </div>
          <span className="summary-bar-ms">{thoughtAvg}ms</span>
        </div>
      </div>

      <div className="summary-details">
        {results.map(r => {
          const cfg = TESTS.find(t => t.id === r.type)!;
          return (
            <div key={r.type} className="summary-detail-row">
              <span>{cfg.icon} {cfg.label}</span>
              <span className="summary-detail-val">{r.avgTime}ms</span>
            </div>
          );
        })}
      </div>

      <div className="summary-insight">
        {overhead < 30 ? '🌟 驚異的！思考と反射の差がほとんどありません。' :
         overhead < 100 ? '✅ 脳内処理が効率的。認知コストが低いタイプです。' :
         overhead < 200 ? '🟡 思考時に慎重になるタイプ。正確さを重視しています。' :
         '🔵 じっくり考えるタイプ。反射よりも熟慮派です。'}
      </div>

      <button className="reset-btn" onClick={onReset}>↺ もう一度測定する</button>
    </div>
  );
}
