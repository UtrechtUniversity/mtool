import fitScreenIcon from "@material-symbols/svg-400/outlined/fit_screen.svg";
import zoomInIcon from "@material-symbols/svg-400/outlined/zoom_in.svg";
import zoomOutIcon from "@material-symbols/svg-400/outlined/zoom_out.svg";
// A placeholder until the icon of the design arrives (#243).
import {
  audioButtonPlace,
  BarChartCanvas,
  barChartPanelLayout,
  canvasSettings,
  factorSettings,
  firstStep,
  fixedIconName,
  isCanvasStep,
  LARGE_CANVAS,
  MappingCanvas,
  nextStep,
  NO_ZOOM,
  preloadImages,
  PRACTICE_FIXED_ICON,
  PRACTICE_ICONS,
  practiceSolutionCorrect,
  previousMappingScreen,
  previousStep,
  rightPanelLayout,
  steps,
  type Box,
  type ButtonLabel,
  type CanvasStep,
  type FlowStudy,
  type IconLabel,
  type MappingSnapshot,
  type Step,
  type VideoStep,
  type View,
  ZOOM_MAX,
  zoomButtonPlaces,
  zoomMin,
} from "@mtool/mapping";
import {
  absoluteUrl,
  buttonLabelsWithDefaults,
  DEFAULT_DIRECTION_ERROR_MESSAGE,
  DEFAULT_MEDIA,
  DEFAULT_PATH_ERROR_MESSAGE,
  DEFAULT_PRACTICE_FAIL_TEXT,
  richTextIsEmpty,
  type ParticipantStudy,
  type SessionData,
} from "@mtool/schemas";
import { Button } from "@mtool/ui/components/button";
import { Icon } from "@mtool/ui/components/icon";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@mtool/ui/components/dialog";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Link, type ShouldRevalidateFunctionArgs, useLocation, useNavigate } from "react-router";
import { IconLabels } from "../components/icon-labels";
import { ButtonLabels, PanelTooltip } from "../components/panel-tooltip";
import { NewConcept } from "../components/new-concept";
import { PracticeHelpImage } from "../components/practice-help";
import { FaqDialog } from "../components/faq";
import { RichText } from "../components/rich-text";
import { pauseAudio, playAudio, preloadAudio } from "../lib/audio";
import { Autosave, type SaveStatus } from "../lib/autosave";
import {
  clearAudioChoice,
  closeOfflineSession,
  clearFinalUpload,
  closeSession,
  fetchStudy,
  finalUploads,
  loadAudioChoice,
  loadModels,
  markSubmitted,
  openOfflineSession,
  openSession,
  ownSubmittedUser,
  saveAudioChoice,
  saveFinalUpload,
  saveModel,
  secondsSince,
  surveyUrl,
  upload,
  type ParticipantSession,
  type SavedModels,
} from "../lib/session";
import { seededShuffle } from "../lib/shuffle";
import { studyImages } from "../offline/download";
import { saveOffline, useOfflineSync } from "../offline/sync";
import type { Route } from "./+types/study";

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  try {
    return { study: await fetchStudy(params.id), unreachable: false };
  } catch {
    return { study: null, unreachable: true };
  }
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.study?.title ?? "M-Tool" }];
}

// Moving between the screens of a study only changes the URL hash (#27); the study stays loaded.
export function shouldRevalidate({ currentUrl, nextUrl }: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname !== nextUrl.pathname;
}

type Screen = "menu" | "consent" | "decline" | "video" | CanvasStep | "thankYouScreen";
type ResultStep = Exclude<CanvasStep, "practiceMapping">;
// Where the participant is, kept in the URL hash so the browser's back and forward buttons and a
// reload lead to the same screen (#27). The start screen has no hash.
type Place = "menu" | "consent" | "decline" | Step;
const placeOf = (hash: string) => (hash.slice(1) || "menu") as Place;
const hashOf = (p: Place) => (p === "menu" ? "" : p);

// The plain HTML buttons of the reference version, at its 16px font size.
const participantButton = "h-9 text-base font-normal";

const CANVAS_STEPS: CanvasStep[] = ["practiceMapping", "mapping1", "mapping2", "barChartDrawing"];
const RESULT_STEPS: Screen[] = ["mapping1", "mapping2", "barChartDrawing"];
const UNWARNED: Screen[] = ["menu", "consent", "decline", "thankYouScreen"];
const resultField = { mapping1: "mapping1Result", mapping2: "mapping2Result", barChartDrawing: "barChartResult" } as const;

export default function Study({ loaderData }: Route.ComponentProps) {
  const { study, unreachable } = loaderData;
  if (!study) return <Message text={unreachable ? NOT_OFFLINE : "No study with given ID!"} />;
  return <StudyRunner key={study.id} study={study} />;
}

export const NOT_OFFLINE = "This page is not available offline. Please connect to the internet and try again.";

export function Message({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <div className="screen">
      <div className="centered explanation">
        <p>{text}</p>
        {children}
      </div>
    </div>
  );
}

function flowOf(s: ParticipantStudy): FlowStudy {
  return {
    useConsent: s.useConsent,
    practiceActivated: s.practice.activated,
    useMapping1: !!s.mapping1,
    useMapping2: !!s.mapping2,
    useBarChart: !!s.barChart,
    skippedInstructions: VIDEO_STEPS.filter((step) => instructionOf(s, step).kind === "none"),
  };
}

const VIDEO_STEPS: VideoStep[] = ["introduction", "mapping1Instructions", "mapping2Instructions", "barChartInstructions"];

/** What an instruction step shows (#31); the bar chart has its video only. */
function instructionOf(s: ParticipantStudy, step: VideoStep) {
  const i = step === "introduction" ? s.introduction : step === "mapping1Instructions" ? s.mapping1 : step === "mapping2Instructions" ? s.mapping2 : null;
  return { kind: i?.instruction ?? "video", text: i?.instructionText ?? "" };
}

const videoUrl = (s: ParticipantStudy, step: VideoStep) =>
  ({
    introduction: s.introductionVideo,
    mapping1Instructions: s.mapping1?.video,
    mapping2Instructions: s.mapping2?.video,
    barChartInstructions: s.barChart?.video,
  })[step] ?? "";

/**
 * A video that reaches the browser without byte ranges, e.g. through a proxy or virus scanner that
 * drops them, can't be moved forward in Chrome, not even within the loaded part (#262). From memory it can.
 */
async function makeSeekable(video: HTMLVideoElement) {
  const { seekable, duration } = video;
  const src = video.currentSrc;
  if (!Number.isFinite(duration) || src.startsWith("blob:") || (seekable.length > 0 && seekable.end(seekable.length - 1) >= duration - 0.5)) return;
  try {
    const response = await fetch(src);
    if (!response.ok) return;
    const blob = await response.blob();
    // A video that ended has moved the participant on; setting its place again would end it a second time.
    if (video.currentSrc !== src || video.ended) return;
    const { currentTime, paused } = video;
    video.src = URL.createObjectURL(blob);
    video.currentTime = currentTime;
    if (!paused) void video.play().catch(() => undefined);
  } catch {
    // A video on another site that refuses the request keeps playing as it was.
  }
}

const screenAudio = (s: ParticipantStudy, step: CanvasStep) =>
  ({ practiceMapping: s.practice.audio, mapping1: s.mapping1?.audio, mapping2: s.mapping2?.audio, barChartDrawing: s.barChart?.audio })[step] ?? "";

/** The audio a screen plays when it opens, which the sound button turns on and off (#30). */
function instructionSound(s: ParticipantStudy, screen: Screen) {
  if (screen === "menu") return s.welcomeAudio;
  if (screen === "consent") return s.consentAudio ?? "";
  if (screen === "thankYouScreen") return s.thankYouAudio;
  return CANVAS_STEPS.includes(screen as CanvasStep) ? screenAudio(s, screen as CanvasStep) : "";
}

const SOUND_BLOCKED_MESSAGE = "Your browser turned the sound off. Click the sound button to turn it on.";

/** Whether a screen has a FAQ button, an icon after question (#29). */
const hasFaq = (s: ParticipantStudy, screen: Screen) => (screen === "mapping1" || screen === "mapping2") && !!s[screen]?.faq?.length;

/** Whether a screen has a Written task instruction icon next to replay (#243, #364), on the Mapping screens and the Practice task. */
const hasReminder = (s: ParticipantStudy, screen: Screen) => (screen === "practiceMapping" ? !!s.practice.helpText : (screen === "mapping1" || screen === "mapping2") && !!s[screen]?.reminder);

// Increases with every build, also across page loads, so the server can keep the newest upload of a screen.
let lastVersion = 0;
const nextVersion = () => (lastVersion = Math.max(Date.now(), lastVersion + 1));

function resultOf(canvas: MappingCanvas | BarChartCanvas | undefined, start = new Date(), duration = secondsSince(start)) {
  const base = { start: String(start), duration, version: nextVersion() };
  if (canvas instanceof BarChartCanvas) return { ...base, bars: canvas.result() };
  const customIcons = canvas?.customIcons() ?? [];
  return { ...base, connections: canvas?.result() ?? [], layout: canvas?.layout(), fixedIcon: canvas?.fixedIconResult(), ...(customIcons.length ? { customIcons } : {}) };
}

/**
 * The participant flow of the reference version (participant/tool.js and participant.html).
 * `offline`: the study runs from the device (see routes/offline-study.tsx); the responses are
 * stored on the device until they are uploaded.
 */
export function StudyRunner({ study, offline = false }: { study: ParticipantStudy; offline?: boolean }) {
  const flow = flowOf(study);
  const labelTexts = buttonLabelsWithDefaults(study.buttonLabels);
  const [screen, setScreen] = useState<Screen>("menu");
  const [videoStep, setVideoStep] = useState<VideoStep>("introduction");
  const [userId, setUserId] = useState("");
  // Canvas callbacks are created once; refs keep them current.
  const userIdRef = useRef("");
  // Canvas callbacks read the current screen and sound setting from refs.
  const screenRef = useRef<Screen>("menu");
  const [audioOn, setAudioOn] = useState(false);
  const audioOnRef = useRef(false);
  // Turned off with the sound button, now or earlier in the session: only then replay, the icon names and the feedback sounds are silent (#295).
  const mutedByParticipant = useRef(false);
  // Off because the browser blocked autoplay, not by the participant's choice (#432).
  const [blockedByBrowser, setBlockedByBrowser] = useState(false);
  const [windowSize, setWindowSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const navigate = useNavigate();
  const { hash, pathname, search } = useLocation();
  const place = useRef<Place>(placeOf(hash));
  const submitted = useRef(false);
  // Set while the browser goes back for the app's previous button: the step it left, and the timer for when it doesn't.
  const goingBack = useRef<{ from: Step; timer: ReturnType<typeof setTimeout> }>(null);
  // The browser didn't go back for the previous button, so the next click on it adds an entry instead.
  const backFailed = useRef(false);
  // The history state of the entry of the current place.
  const entry = useRef(window.history.state?.usr);
  const [submitStep, setSubmitStep] = useState<ResultStep | null>(null);
  const [practiceWarning, setPracticeWarning] = useState(false);
  // The message of the direction check (#36), shown in the same pop-up as the practice warning.
  const [directionMessage, setDirectionMessage] = useState("");
  const [videoLoading, setVideoLoading] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [faqOpen, setFaqOpen] = useState(false);
  const [practiceHelpOpen, setPracticeHelpOpen] = useState(false);
  const [iconLabels, setIconLabels] = useState<Partial<Record<Screen, IconLabel[]>>>({});
  const [buttonLabels, setButtonLabels] = useState<Partial<Record<Screen, ButtonLabel[]>>>({});
  const [newConceptBoxes, setNewConceptBoxes] = useState<Partial<Record<Screen, Box>>>({});
  const [zooms, setZooms] = useState<Partial<Record<Screen, View>>>({});
  const [practiceView, setPracticeView] = useState<View>(NO_ZOOM);
  // A concept added before the icons and a saved model are in place would take their names and order.
  const [readyScreens, setReadyScreens] = useState<Partial<Record<Screen, true>>>({});
  const videoRef = useRef<HTMLVideoElement>(null);
  const hosts = useRef<Partial<Record<CanvasStep, HTMLDivElement | null>>>({});
  const canvases = useRef<Partial<Record<CanvasStep, MappingCanvas | BarChartCanvas>>>({});
  const starts = useRef<Partial<Record<CanvasStep, Date>>>({});
  const started = useRef(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const autosave = useRef<Autosave<ResultStep>>(null);
  // Fixed when the participant leaves a screen, so a later retry does not count the time spent elsewhere.
  const durations = useRef<Partial<Record<CanvasStep, number>>>({});
  const session = useRef<ParticipantSession>(null);
  const savedModels = useRef<SavedModels>({});
  const send = offline ? saveOffline : upload;
  const sync = useOfflineSync(offline);

  // A participant who already submitted in this tab sees the thank-you page again; a returning one
  // continues on the screen in the URL, with the saved model.
  const resume = useEffectEvent((id: string, alreadySubmitted: boolean, isNew: boolean) => {
    for (const data of finalUploads(study.id)) deliverFinal(data);
    userIdRef.current = id;
    setUserId(id);
    if (alreadySubmitted) {
      submitted.current = true;
      displayThankYou(true);
      return;
    }
    const target = isNew ? "menu" : place.current;
    if (target === "menu" || target === "decline" || !reachable(target)) {
      showScreen("menu", "menu", true);
      playInstruction(study.welcomeAudio);
    } else if (target === "consent") displayConsent();
    else displayStep(target);
  });

  // The browser's back or forward button changed the hash.
  const followHistory = useEffectEvent((target: Place) => {
    const from = screen;
    const leave = () => {
      if (from === "practiceMapping" || from === "mapping1" || from === "mapping2" || from === "barChartDrawing") {
        leaveCanvas(from);
        if (from !== "practiceMapping") autosave.current?.change(from);
        autosave.current?.flush();
      }
    };
    // Leaving the study: this runner stays mounted while the next page loads and must not navigate.
    if (window.location.pathname !== pathname || window.location.search !== search) {
      leave();
      return;
    }
    const back = goingBack.current?.from;
    stopGoingBack();
    backFailed.current = false;
    // The previous button landed on an entry that isn't the previous step, e.g. a second entry of this screen
    // left by a corrected address: carry on from this entry, so one click always leads to the previous step.
    if (back && !submitted.current && target !== previousStep(flow, back)) {
      goBack(back);
      return;
    }
    if (target === place.current) return;
    setSubmitStep(null);
    if (submitted.current) {
      place.current = target;
      displayThankYou(true);
      return;
    }
    if (!reachable(target)) {
      void navigate({ search: window.location.search, hash: hashOf(place.current) }, { replace: true, state: entry.current });
      return;
    }
    leave();
    place.current = target;
    entry.current = window.history.state?.usr;
    if (target === "consent") displayConsent();
    else if (target === "menu" || target === "decline") showScreen(target);
    else displayStep(target);
  });

  // From the browser's event rather than the router's location: going back right after the app went
  // forward can leave the router's rendered hash unchanged, so the screen would not follow (#266).
  useEffect(() => {
    const pop = () => followHistory(placeOf(window.location.hash));
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // From the welcome page on, so the screens open without waiting for their icons (#69).
    preloadImages(studyImages(study));
    if (study.practice.activated && study.practice.failFeedback === "audio") preloadAudio(study.practice.failAudio);
    if (study.mapping1?.directionCheck || study.mapping2?.directionCheck) {
      preloadAudio(DEFAULT_MEDIA.connectionFailAudio);
      preloadAudio(DEFAULT_MEDIA.pathFailAudio);
    }
    void (async () => {
      const done = await ownSubmittedUser(study.id);
      const s = done === null ? await (offline ? openOfflineSession(study.id) : openSession(study.id)) : null;
      session.current = s;
      if (s?.isNew) void send(study.id, { id: s.userId, startedAt: new Date(s.sessionStart).toISOString() });
      else if (s) savedModels.current = loadModels(study.id, s.userId);
      // The choice belongs to the participant who made it, not to the next one in this tab.
      if (s?.isNew) clearAudioChoice(study.id);
      const choice = loadAudioChoice(study.id);
      mutedByParticipant.current = choice === false;
      const on = choice ?? !!study.instructionAudio;
      audioOnRef.current = on;
      setAudioOn(on);
      resume(done ?? s?.userId ?? "", done !== null, s?.isNew ?? false);
    })();
  }, [study, offline, send]);

  useEffect(() => {
    const saver = new Autosave<ResultStep>({
      build: (keys) => ({ id: userIdRef.current, ...Object.fromEntries(keys.map((key) => [resultField[key], resultOf(canvases.current[key], starts.current[key], durations.current[key])])) }),
      send: (data) => send(study.id, data),
      onStatus: setSaveStatus,
    });
    autosave.current = saver;
    const leave = () => saver.flush(true);
    const hidden = () => document.visibilityState === "hidden" && saver.flush(true);
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hidden);
      saver.dispose();
    };
  }, [study, send]);

  // A session is never resumed in another tab (#164), so the browser asks before the tab is closed
  // or left. Not before consent, where nothing is lost, and not after submitting.
  const unfinished = !UNWARNED.includes(screen);
  useEffect(() => {
    if (!unfinished) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unfinished]);

  useEffect(() => {
    const all = canvases.current;
    const resizeAll = () => {
      for (const c of Object.values(all)) void c?.resize(window.innerWidth, window.innerHeight);
      setWindowSize({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener("resize", resizeAll);
    return () => {
      window.removeEventListener("resize", resizeAll);
      for (const c of Object.values(all)) c?.dispose();
    };
  }, []);

  function setAudio(on: boolean) {
    audioOnRef.current = on;
    setAudioOn(on);
    if (on) setBlockedByBrowser(false);
  }

  // When the browser blocks autoplay, the button shows the sound as off, so one tap starts it.
  function playInstruction(src: string) {
    if (!audioOnRef.current || !src) return;
    void playAudio(src).then((ok) => {
      if (ok || !audioOnRef.current) return;
      setAudio(false);
      setBlockedByBrowser(true);
    });
  }

  // The browser allows sound after a click, so the participant's next click on a button of the study turns
  // back on what the browser turned off (#432): a button that opens another screen plays that screen's audio,
  // any other button the audio of this screen. The sound button itself is the participant's own choice.
  const unblockAudio = useEffectEvent((target: EventTarget | null) => {
    const button = target instanceof Element ? target.closest("button") : null;
    if (!button || button.classList.contains("audio-toggle") || mutedByParticipant.current) return;
    const before = screenRef.current;
    setAudio(true);
    setTimeout(() => {
      if (screenRef.current === before) playInstruction(instructionSound(study, before));
    });
  });

  useEffect(() => {
    if (!blockedByBrowser) return;
    // In the capture phase, so the sound is on before the button opens the next screen.
    const click = (e: MouseEvent) => unblockAudio(e.target);
    window.addEventListener("click", click, true);
    return () => window.removeEventListener("click", click, true);
  }, [blockedByBrowser]);

  // Replay and the icon names: silent while the participant has turned the sound off (#295). Off only
  // because the browser blocked autoplay or the study doesn't play it automatically, a click plays it and
  // turns the sound on, so the button shows what is heard.
  function playOnRequest(src: string) {
    if (!src || mutedByParticipant.current) return;
    void playAudio(src).then((ok) => {
      if (ok && !audioOnRef.current && !mutedByParticipant.current) setAudio(true);
    });
  }

  function toggleAudio() {
    const on = !audioOnRef.current;
    mutedByParticipant.current = !on;
    setAudio(on);
    setBlockedByBrowser(false);
    saveAudioChoice(study.id, on);
    if (on) playInstruction(instructionSound(study, screenRef.current));
    else pauseAudio();
  }

  /** Whether the browser may lead to `p`; the thank-you page only comes after submitting. */
  function reachable(p: Place) {
    if (p === "menu" || p === "decline") return true;
    if (p === "consent") return study.useConsent;
    return p !== "thankYouScreen" && steps(flow).includes(p);
  }

  // Optional parameters instead of defaults: React Router's build can't split a route module whose
  // exported component has default parameters in nested functions.
  function showScreen(next: Screen, where?: Place, replace?: boolean) {
    if (goingBack.current) return;
    const at = where ?? (next as Place);
    if (at !== place.current) {
      // Each history entry remembers the place below it, so the previous button can go back in the history (#266).
      const state = replace ? window.history.state?.usr : { below: place.current };
      place.current = at;
      entry.current = state;
      void navigate({ search: window.location.search, hash: hashOf(at) }, { replace: replace === true, state });
    }
    screenRef.current = next;
    pauseAudio();
    videoRef.current?.pause();
    setScreen(next);
    setReminderOpen(next === "mapping1" || next === "mapping2");
    setFaqOpen(false);
  }

  function displayConsent() {
    if (goingBack.current) return;
    showScreen("consent");
    playInstruction(instructionSound(study, "consent"));
  }

  function displayVideo(step: VideoStep) {
    showScreen("video", step);
    setVideoStep(step);
    const video = videoRef.current;
    if (video && instructionOf(study, step).kind === "video") {
      setVideoLoading(true);
      if (video.src.startsWith("blob:")) URL.revokeObjectURL(video.src);
      video.src = videoUrl(study, step);
      void video.play().catch(() => undefined);
    }
  }

  function displayCanvas(step: CanvasStep) {
    showScreen(step);
    playInstruction(screenAudio(study, step));
    starts.current[step] = new Date();
    delete durations.current[step];
    const existing = canvases.current[step];
    if (existing) {
      if (existing instanceof MappingCanvas) existing.reset();
      return;
    }
    const host = hosts.current[step];
    if (!host) return;
    const el = document.createElement("canvas");
    host.replaceChildren(el);
    const common = {
      width: window.innerWidth,
      height: window.innerHeight,
      onNext: () => onNext(step),
      onPrevious: () => {
        leaveCanvas(step);
        autosave.current?.flush();
        goBack(step);
      },
      onReplay: () => playOnRequest(screenAudio(study, step)),
      onChange: step === "practiceMapping" ? undefined : () => onCanvasChange(step),
    };
    const saved = savedModels.current[step];
    delete savedModels.current[step];
    const markReady = (ready: Promise<void>) =>
      void ready.then(() => {
        host.dataset.ready = "true";
        setReadyScreens((all) => ({ ...all, [step]: true }));
      });
    if (step === "barChartDrawing") {
      const chart = new BarChartCanvas(el, {
        ...common,
        barChart: study.barChart!,
        showPrevious: previousMappingScreen(flow, step) !== null,
        onButtonLabels: (labels) => setButtonLabels((all) => ({ ...all, [step]: labels })),
        buttonLabels: labelTexts,
      });
      canvases.current[step] = chart;
      markReady(Array.isArray(saved) ? chart.restore(saved as number[]) : chart.ready);
      return;
    }
    const task = step === "practiceMapping" ? study.practice.task : null;
    const mapping =
      step === "practiceMapping"
        ? {
            icons: task?.icons ?? PRACTICE_ICONS,
            fixedIcon: task ? task.fixedIcon : PRACTICE_FIXED_ICON,
            fixedIconName: task ? task.fixedIconName : fixedIconName(PRACTICE_FIXED_ICON),
            fixedIconPosition: task?.fixedIconPosition,
            fixedIconMovable: true,
          }
        : step === "mapping1"
          ? study.mapping1!
          : study.mapping2!;
    const screen = step === "practiceMapping" ? null : step === "mapping1" ? study.mapping1! : study.mapping2!;
    const canvas = new MappingCanvas(el, {
      ...common,
      startIcon: screen?.startIcon,
      startIconName: screen?.startIconName,
      startIconPosition: screen?.startIconPosition,
      startIconMovable: screen?.startIconMovable,
      centerIcon: screen?.centerIcon,
      centerIconName: screen?.centerIconName,
      centerIconPosition: screen?.centerIconPosition,
      centerIconMovable: screen?.centerIconMovable,
      directionCheck: screen?.directionCheck,
      onDirectionError: () => {
        setDirectionMessage(study.directionErrorMessage || DEFAULT_DIRECTION_ERROR_MESSAGE);
        if (!mutedByParticipant.current) void playAudio(DEFAULT_MEDIA.connectionFailAudio);
      },
      mappingType: step,
      icons: mapping.icons,
      // Seeded by the session, so going back to the screen or reloading keeps the order. Only the panel places
      // are shuffled: a saved model refers to icons by index, also when the researcher changes the setting later.
      panelOrder: screen?.randomizedIcons ? seededShuffle(mapping.icons.map((_, i) => i), `${userIdRef.current}/${step}`) : undefined,
      fixedIcon: mapping.fixedIcon,
      fixedIconName: mapping.fixedIconName || (mapping.fixedIcon ? fixedIconName(mapping.fixedIcon) : ""),
      fixedIconPosition: mapping.fixedIconPosition,
      fixedIconMovable: mapping.fixedIconMovable,
      ownPractice: !!task,
      arrows: task?.arrows ?? {
        usePositiveArrows: study.usePositiveArrows,
        useNegativeArrows: study.useNegativeArrows,
        useDoubleHeadedArrows: study.useDoubleHeadedArrows,
        useWeightedArrows: study.useWeightedArrows,
      },
      showPrevious: true,
      reminderButton: hasReminder(study, step),
      faqButton: hasFaq(study, step),
      onIconLabels: (labels) => setIconLabels((all) => ({ ...all, [step]: labels })),
      onButtonLabels: (labels) => setButtonLabels((all) => ({ ...all, [step]: labels })),
      buttonLabels: labelTexts,
      customIcons: step !== "practiceMapping" && !!study.customIcons,
      onNewConceptBox: (box) => setNewConceptBoxes((all) => ({ ...all, [step]: box })),
      onZoom: (view) => {
        setZooms((all) => ({ ...all, [step]: view }));
        if (step === "practiceMapping") setPracticeView(view);
      },
      wheelZoom: study.wheelZoom !== false,
      placeIcons: study.placeIcons ?? "drag",
      zoomButtons: true,
      largeCanvas: true,
      // The icon names after the question mark are instruction audio too, so the sound button silences them (#295).
      playAudio: playOnRequest,
    });
    canvases.current[step] = canvas;
    markReady(saved && step !== "practiceMapping" ? canvas.restore(saved as MappingSnapshot) : canvas.ready);
  }

  function onCanvasChange(step: ResultStep) {
    const c = canvases.current[step];
    if (c) saveModel(study.id, userIdRef.current, step, c.snapshot());
    autosave.current?.change(step);
  }

  function onNext(step: CanvasStep) {
    if (goingBack.current) return;
    const next = nextStep(flow, step);
    if (step === "practiceMapping") {
      const canvas = canvases.current.practiceMapping as MappingCanvas | undefined;
      if (canvas && practiceSolutionCorrect(canvas.result(), study.practice.task?.solution, canvas.placedIcons())) displayStep(next);
      // Muted by the participant, the warning stands in for the fail audio, so a wrong solution always gets feedback (#295).
      else if (study.practice.failFeedback === "text" || mutedByParticipant.current) setPracticeWarning(true);
      else void playAudio(study.practice.failAudio);
      return;
    }
    const canvas = canvases.current[step];
    if (canvas instanceof MappingCanvas && canvas.pathMissing()) {
      setDirectionMessage(study.pathErrorMessage || DEFAULT_PATH_ERROR_MESSAGE);
      if (!mutedByParticipant.current) void playAudio(DEFAULT_MEDIA.pathFailAudio);
      return;
    }
    if (next === "thankYouScreen") {
      setSubmitStep(step);
      return;
    }
    leaveCanvas(step);
    autosave.current?.change(step);
    autosave.current?.flush();
    displayStep(next);
  }

  /** "Submit" confirmed on the last screen: the session gets its end time and can't be changed any more. */
  function submit(step: ResultStep) {
    // The thank-you page must show, also when the previous button was clicked just before.
    stopGoingBack();
    setSubmitStep(null);
    leaveCanvas(step);
    // One upload with every screen and the start time, so it is complete even when an earlier
    // upload is still on its way; that one is refused once this one has locked the session.
    autosave.current?.dispose();
    const start = session.current?.sessionStart;
    const data: SessionData = {
      id: userIdRef.current,
      ...(start && { startedAt: new Date(start).toISOString(), duration: secondsSince(new Date(start)) }),
      finishedAt: new Date().toISOString(),
      ...Object.fromEntries(
        (Object.keys(resultField) as ResultStep[]).filter((key) => canvases.current[key]).map((key) => [resultField[key], resultOf(canvases.current[key], starts.current[key], durations.current[key])]),
      ),
    };
    saveFinalUpload(study.id, data);
    deliverFinal(data);
    submitted.current = true;
    if (offline) closeOfflineSession(study.id);
    else closeSession(study.id);
    markSubmitted(study.id, userIdRef.current);
    displayThankYou();
    playInstruction(study.thankYouAudio);
  }

  // Retried until the server has it; a reload or a new tab carries on from storage.
  function deliverFinal(data: SessionData) {
    void send(study.id, data).then((ok) => {
      if (ok) clearFinalUpload(study.id, data.id);
      else setTimeout(() => deliverFinal(data), 5000);
    });
  }

  function leaveCanvas(step: CanvasStep) {
    const start = starts.current[step];
    if (start) durations.current[step] = secondsSince(start);
  }

  function displayStep(step: Step) {
    if (goingBack.current) return;
    if (step === "thankYouScreen") displayThankYou();
    else if (isCanvasStep(step)) displayCanvas(step);
    else displayVideo(step);
  }

  function displayThankYou(replace?: boolean) {
    showScreen("thankYouScreen", "thankYouScreen", replace);
  }

  function videoForward() {
    displayStep(nextStep(flow, videoStep));
  }

  function goBack(from: Step) {
    const previous = previousStep(flow, from);
    // Back in the history instead of a new entry, or the browser's back button would lead forward (#266).
    // Only when the entry below is known to be the previous step; an entry opened by its address has none below it.
    if (window.history.state?.usr?.below !== previous || backFailed.current) {
      backFailed.current = false;
      if (previous === "menu") showScreen(previous);
      else if (previous === "consent") displayConsent();
      else displayStep(previous);
      return;
    }
    // The screen follows the history, so until the browser has gone back nothing else may change the screen:
    // a new entry pushed in between would be the one the browser goes back from.
    if (goingBack.current) return;
    const timer = setTimeout(() => {
      // The browser didn't go back, e.g. the participant stayed after "Leave site?". Not shown from here:
      // a browser that is only slow would then go back from the new entry.
      stopGoingBack();
      backFailed.current = true;
    }, 1000);
    goingBack.current = { from, timer };
    void navigate(-1);
  }

  function stopGoingBack() {
    if (goingBack.current) clearTimeout(goingBack.current.timer);
    goingBack.current = null;
  }

  const start = () => (study.useConsent ? displayConsent() : displayStep(firstStep(flow)));
  // The API makes these links absolute, but studies downloaded to the device before that still have them as entered.
  const surveyLink = surveyUrl(absoluteUrl(study.survey), userId);
  const consentLink = absoluteUrl(study.consentLink);
  const shown = (s: Screen) => ({ display: screen === s ? "block" : "none" });
  const instruction = instructionOf(study, videoStep);
  const screenIcons = screen === "practiceMapping" ? (study.practice.task?.icons ?? PRACTICE_ICONS) : screen === "mapping1" || screen === "mapping2" ? (study[screen]?.icons ?? []) : [];
  // Also for the icon names, which the sound button silences (#295).
  const soundButton = !!instructionSound(study, screen) || screenIcons.some((i) => i.audio);
  const cs = canvasSettings(windowSize.w, windowSize.h);
  const panel = rightPanelLayout(cs, hasReminder(study, screen), hasFaq(study, screen));
  const panelBox = { left: cs.w - cs.rightSideWidth, width: cs.rightSideWidth };
  const onMappingScreen = screen === "practiceMapping" || screen === "mapping1" || screen === "mapping2";
  const onBarChart = screen === "barChartDrawing";
  const audioButton = onMappingScreen || onBarChart ? { size: panel.iconSize, at: onBarChart ? barChartPanelLayout(cs).sound : panel.sound } : audioButtonPlace(cs);
  // With the icon size of the screen's canvas, so the zoom buttons stay clear of a fixed icon in their corner.
  const zoomIcons = screenIcons.length;
  const zoomIconSize = onMappingScreen ? factorSettings(cs, screen, zoomIcons, screen !== "practiceMapping" && !!study.customIcons, !!study.practice.task).iconSize : 0;
  const zoomButtons = zoomButtonPlaces(cs, zoomIconSize);
  const zoom = zooms[screen];
  const reminder = screen === "mapping1" || screen === "mapping2" ? (study[screen]?.reminder ?? "") : "";
  const faq = screen === "mapping1" || screen === "mapping2" ? (study[screen]?.faq ?? []) : [];
  const practiceTask = study.practice.task;
  const practiceHelpText = screen === "practiceMapping" ? (study.practice.helpText ?? "") : "";

  return (
    <>
      <div className="screen" style={shown("menu")} data-screen="menu">
        <div className="centered">
          {!richTextIsEmpty(study.welcome) && (
            <>
              <RichText className="message my-4" html={study.welcome} />
              <br />
            </>
          )}
          <Button id="btn-introduction" type="button" variant="outline" className={`${participantButton} w-full`} onClick={start}>
            Start
          </Button>
        </div>
      </div>

      <div className="screen" style={shown("consent")} data-screen="consent">
        <div className="centered">
          <h2 className="my-5 text-2xl font-bold">Consent Form</h2>
          {study.consentText.trim() && <RichText className="message my-4" html={study.consentText} />}
          {consentLink && (
            <a href={consentLink} target="_blank" rel="noopener noreferrer" className="underline">
              Link to external consent page
            </a>
          )}
          <br />
          <Button type="button" variant="outline" className={participantButton} onClick={() => displayStep(firstStep(flow))}>
            Accept
          </Button>
          <br />
          <br />
          <Button
            type="button"
            variant="outline"
            className={participantButton}
            onClick={() => {
              if (consentLink) window.location.href = consentLink;
              else showScreen("decline");
            }}
          >
            Decline
          </Button>
        </div>
      </div>

      <div className="screen" style={shown("decline")} data-screen="decline">
        <div className="centered explanation">
          <p>
            Thank you for your interest in this study. You have clicked &apos;decline&apos; in response to the information on the consent form page. Because you did
            not provide your consent to participate in the study, this is the end of the study. If you did not intend to decline to participate, please refresh
            your browser to restart the study.
          </p>
        </div>
      </div>

      <div className="screen video-screen" style={{ display: screen === "video" ? "flex" : "none" }} data-screen="video">
        <button type="button" className="video-nav" aria-label="Previous" onClick={() => goBack(videoStep)}>
          <img src="/participant/buttons/previous.png" alt="" />
        </button>
        {instruction.kind === "text" && <RichText className="instruction-text" html={instruction.text} />}
        <video ref={videoRef} controls onLoadedMetadata={(e) => void makeSeekable(e.currentTarget)} onEnded={videoForward} onCanPlay={() => setVideoLoading(false)} onError={() => setVideoLoading(false)} hidden={instruction.kind === "text"} />
        {videoLoading && (
          <p className="video-loading" role="status">
            Loading...
          </p>
        )}
        <button type="button" className="video-nav" aria-label="Next" onClick={videoForward}>
          <img src="/participant/buttons/next.png" alt="" />
        </button>
      </div>

      {CANVAS_STEPS.map((step) => (
        <div key={step} className="screen canvas-host" style={shown(step)} data-screen={step} ref={(el) => void (hosts.current[step] = el)} />
      ))}
      {iconLabels[screen] && <IconLabels key={screen} labels={iconLabels[screen]} />}
      {buttonLabels[screen] && (
        <ButtonLabels key={`buttons-${screen}`} labels={buttonLabels[screen]} panel={panelBox} onPress={(key) => canvases.current[screen as CanvasStep]?.press(key)} />
      )}
      {newConceptBoxes[screen] && readyScreens[screen] && (
        <NewConcept key={`concept-${screen}`} box={newConceptBoxes[screen]} onAdd={(name) => (canvases.current[screen as CanvasStep] as MappingCanvas).addCustomIcon(name)} />
      )}

      {zoom !== undefined &&
        (
          [
            { name: "Zoom out", place: zoomButtons.zoomOut, icon: zoomOutIcon, disabled: zoom.zoom <= zoomMin(LARGE_CANVAS), zoom: (c: MappingCanvas) => c.zoomOut() },
            // Back to 100% in the middle, where the screen opens (#304).
            { name: "Reset zoom", place: zoomButtons.reset, icon: fitScreenIcon, disabled: zoom.zoom === 1 && zoom.x === 0 && zoom.y === 0, zoom: (c: MappingCanvas) => c.resetZoom() },
            { name: "Zoom in", place: zoomButtons.zoomIn, icon: zoomInIcon, disabled: zoom.zoom >= ZOOM_MAX, zoom: (c: MappingCanvas) => c.zoomIn() },
          ] as const
        ).map((b) => (
          <PanelTooltip key={b.name} label={b.name}>
            <button
              type="button"
              className="zoom-button"
              aria-label={b.name}
              disabled={b.disabled}
              style={{ left: b.place.at.x - b.place.size / 2, top: b.place.at.y - b.place.size / 2, width: b.place.size, height: b.place.size }}
              onClick={() => b.zoom(canvases.current[screen as CanvasStep] as MappingCanvas)}
            >
              <Icon icon={b.icon} className="size-full" />
            </button>
          </PanelTooltip>
        ))}

      {soundButton && (
        <PanelTooltip label={labelTexts.sound} panel={onMappingScreen || onBarChart ? panelBox : undefined}>
          <button
            type="button"
            className="audio-toggle"
            aria-label={labelTexts.sound}
            aria-pressed={audioOn}
            data-audio={audioOn ? "on" : "off"}
            style={{ left: audioButton.at.x - audioButton.size / 2, top: audioButton.at.y - audioButton.size / 2, width: audioButton.size, height: audioButton.size }}
            onClick={toggleAudio}
          >
            <img src={`/participant/buttons/sound-${audioOn ? "on" : "off"}.svg`} alt="" />
          </button>
        </PanelTooltip>
      )}
      {soundButton && blockedByBrowser && (
        <p
          className="sound-blocked"
          role="status"
          data-panel={onMappingScreen || onBarChart ? "right" : "left"}
          style={
            onMappingScreen || onBarChart
              ? { right: cs.w - panelBox.left + 8, top: audioButton.at.y }
              : { left: audioButton.at.x + audioButton.size / 2 + 12, top: audioButton.at.y }
          }
        >
          {SOUND_BLOCKED_MESSAGE}
        </p>
      )}

      {screen === "practiceMapping" && (
        <PracticeHelpImage
          buttonClass={participantButton}
          left={practiceTask?.fixedIconPosition === "top-right"}
          view={practiceView}
          help={
            practiceTask
              ? {
                  ...practiceTask,
                  arrows: practiceTask.arrows ?? {
                    usePositiveArrows: study.usePositiveArrows,
                    useNegativeArrows: study.useNegativeArrows,
                    useDoubleHeadedArrows: study.useDoubleHeadedArrows,
                    useWeightedArrows: study.useWeightedArrows,
                  },
                }
              : undefined
          }
        />
      )}
      {practiceHelpText && (
        <>
          <Dialog open={practiceHelpOpen} onOpenChange={setPracticeHelpOpen}>
            <DialogContent showCloseButton={false} data-testid="practice-help-text">
              <DialogTitle>Written task instruction</DialogTitle>
              <DialogDescription className="text-base whitespace-pre-line text-foreground">{practiceHelpText}</DialogDescription>
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="outline" className={participantButton}>
                    Close
                  </Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}

      <Dialog open={practiceWarning} onOpenChange={setPracticeWarning}>
        <DialogContent showCloseButton={false} data-testid="practice-warning">
          <DialogTitle className="sr-only">Warning</DialogTitle>
          <DialogDescription className="text-base whitespace-pre-line text-foreground">{study.practice.failText || DEFAULT_PRACTICE_FAIL_TEXT}</DialogDescription>
          <DialogFooter>
            <Button type="button" variant="outline" className={participantButton} onClick={() => setPracticeWarning(false)}>
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={directionMessage !== ""} onOpenChange={(open) => !open && setDirectionMessage("")}>
        <DialogContent showCloseButton={false} data-testid="direction-message">
          <DialogTitle className="sr-only">Warning</DialogTitle>
          <DialogDescription className="text-base whitespace-pre-line text-foreground">{directionMessage}</DialogDescription>
          <DialogFooter>
            <Button type="button" variant="outline" className={participantButton} onClick={() => setDirectionMessage("")}>
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={submitStep !== null} onOpenChange={(open) => !open && setSubmitStep(null)}>
        <DialogContent showCloseButton={false} data-testid="submit-confirmation">
          <DialogHeader>
            <DialogTitle>Submit</DialogTitle>
            <DialogDescription className="text-base text-foreground">Are you sure? You can&apos;t make changes after submitting.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" className={participantButton} onClick={() => setSubmitStep(null)}>
              Cancel
            </Button>
            <Button type="button" className={participantButton} onClick={() => submitStep && submit(submitStep)}>
              Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {saveStatus !== "idle" && RESULT_STEPS.includes(screen) && (
        <p className="save-status" data-save-status={saveStatus} aria-live="polite">
          {saveStatus === "saved" ? "Saved" : "Not saved, retrying"}
        </p>
      )}

      {offline && !sync.online && (
        <p className="connection-status" data-connection="offline" aria-live="polite">
          Offline
        </p>
      )}

      {practiceHelpText && panel.reminder && (
        <PanelTooltip label={labelTexts.reminder} panel={panelBox}>
          <button
            type="button"
            className="reminder-button"
            aria-label={labelTexts.reminder}
            style={{ left: panel.reminder.x - panel.iconSize / 2, top: panel.reminder.y - panel.iconSize / 2, width: panel.iconSize, height: panel.iconSize }}
            onClick={() => setPracticeHelpOpen(true)}
          >
            <img src="/participant/buttons/reminder.svg" alt="" />
          </button>
        </PanelTooltip>
      )}
      {panel.faq && (
        <PanelTooltip label={labelTexts.faq} panel={panelBox}>
          <button
            type="button"
            className="faq-button"
            aria-label={labelTexts.faq}
            style={{ left: panel.faq.x - panel.iconSize / 2, top: panel.faq.y - panel.iconSize / 2, width: panel.iconSize, height: panel.iconSize }}
            onClick={() => setFaqOpen(true)}
          >
            <img src="/participant/buttons/faq.svg" alt="" />
          </button>
        </PanelTooltip>
      )}
      {faq.length > 0 && <FaqDialog faq={faq} open={faqOpen} onOpenChange={setFaqOpen} buttonClass={participantButton} />}

      {reminder && panel.reminder && (
        <>
          <PanelTooltip label={labelTexts.reminder} panel={panelBox}>
            <button
              type="button"
              className="reminder-button"
              aria-label={labelTexts.reminder}
              style={{ left: panel.reminder.x - panel.iconSize / 2, top: panel.reminder.y - panel.iconSize / 2, width: panel.iconSize, height: panel.iconSize }}
              onClick={() => setReminderOpen(true)}
            >
              <img src="/participant/buttons/reminder.svg" alt="" />
            </button>
          </PanelTooltip>
          <Dialog open={reminderOpen} onOpenChange={setReminderOpen}>
            <DialogContent aria-describedby={undefined} showCloseButton={false}>
              <DialogHeader>
                <DialogTitle>Written task instruction</DialogTitle>
              </DialogHeader>
              <RichText className="max-h-[60vh] overflow-y-auto" html={reminder} />
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="outline" className={participantButton}>
                    Close
                  </Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}

      <div className="screen" style={shown("thankYouScreen")} data-screen="thankYouScreen">
        <div className="centered explanation">
          {!richTextIsEmpty(study.thanks) && <RichText className="message my-4" html={study.thanks} />}
          {surveyLink && (
            <a id="survey-link" href={surveyLink} target="_blank" rel="noopener noreferrer" className="underline">
              Survey Link
            </a>
          )}
          {offline ? (
            <p className="my-4">
              Thank you for completing the study! <Link to="/offline" className="underline">Back to the studies on this device</Link>
            </p>
          ) : (
            <p className="my-4">Thank you for completing the study! You can now close this tab.</p>
          )}
        </div>
      </div>
    </>
  );
}
