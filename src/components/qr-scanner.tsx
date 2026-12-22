"use client";

import { useEffect, useRef, useState } from "react";

/** How often a frame is read, and how long a code has to be out of sight before
    it counts as shown again. Without the second, the ticket that was just let in
    is still in front of the camera and answers "already checked in". */
const pace = 180;
const away = 2000;

// Not in TypeScript's list of camera features yet.
type Lamp = MediaTrackCapabilities & { torch?: boolean };
const lamp = (track: MediaStreamTrack, torch: boolean) =>
  track.applyConstraints({ advanced: [{ torch } as MediaTrackConstraintSet] });

/** Fills its parent with the camera and reads codes until it is taken away. */
export function QrScanner({
  paused,
  light,
  hint,
  onCode,
  onError,
  onLight,
}: {
  /** Leaves the camera on but reads nothing. */
  paused: boolean;
  /** Whether the phone's lamp should be on. */
  light: boolean;
  /** Replaces the usual instruction. */
  hint?: string;
  /** Answers whether the code was taken. If not, it may be offered again. */
  onCode: (code: string) => boolean;
  onError: (message: string) => void;
  /** Tells whether this camera has a lamp to switch on. */
  onLight: (available: boolean) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const waiting = useRef(paused);
  const camera = useRef<MediaStreamTrack>(undefined);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    waiting.current = paused;
  }, [paused]);
  useEffect(() => {
    const track = camera.current;
    if (!ready || !track || !(track.getCapabilities?.() as Lamp)?.torch) return;
    lamp(track, light).catch(() => onLight(false));
  }, [light, ready, onLight]);

  useEffect(() => {
    const view = video.current!;
    let running = true;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let last: string | undefined;
    let missing = 0;

    // Phones pause the picture when the page goes to the background.
    const wake = () => {
      if (stream && document.visibilityState === "visible")
        view.play().catch(() => {});
    };
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        onError(
          "Camera access requires a supported browser on HTTPS or localhost. You can enter the ticket code.",
        );
        return;
      }
      try {
        const { default: decode } = await import("jsqr");
        if (!running) return;
        const acquired = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 960 },
          },
        });
        if (!running) {
          acquired.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = acquired;
        view.srcObject = stream;
        await view.play();
        if (!running) return;

        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Camera canvas unavailable");
        const [track] = stream.getVideoTracks();
        camera.current = track;
        // Another app took the camera, or it was unplugged.
        track.addEventListener("ended", () => {
          if (running)
            onError("The camera stopped. Scan again or enter the ticket code.");
        });
        onLight(!!(track.getCapabilities?.() as Lamp)?.torch);
        setReady(true);

        function scan() {
          if (!running || !context) return;
          if (
            !waiting.current &&
            view.readyState >= 2 &&
            view.videoWidth &&
            view.videoHeight
          ) {
            const scale = Math.min(
              1,
              768 / Math.max(view.videoWidth, view.videoHeight),
            );
            const width = Math.max(1, Math.round(view.videoWidth * scale));
            const height = Math.max(1, Math.round(view.videoHeight * scale));
            if (canvas.width !== width) canvas.width = width;
            if (canvas.height !== height) canvas.height = height;
            context.drawImage(view, 0, 0, width, height);
            const frame = context.getImageData(0, 0, width, height);
            const code = decode(frame.data, width, height, {
              inversionAttempts: "attemptBoth",
            })?.data;
            if (code) {
              missing = 0;
              if (code !== last && onCode(code)) last = code;
            } else {
              missing += pace;
              if (missing >= away) last = undefined;
            }
          }
          timer = window.setTimeout(scan, pace);
        }

        scan();
      } catch {
        if (running)
          onError(
            "The camera could not start. Check camera permission or enter the ticket code.",
          );
      }
    }

    void start();
    document.addEventListener("visibilitychange", wake);
    return () => {
      running = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      stream?.getTracks().forEach((track) => track.stop());
      camera.current = undefined;
      view.srcObject = null;
    };
  }, [onCode, onError, onLight]);

  return (
    <>
      <video
        ref={video}
        muted
        playsInline
        className="absolute inset-0 size-full object-cover"
        aria-label="QR scanner camera preview"
      />
      {/* Where to hold the code. The whole picture is read all the same. */}
      <svg
        aria-hidden
        viewBox="0 0 100 100"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="absolute top-1/2 left-1/2 size-[min(70cqw,62cqh)] -translate-1/2 drop-shadow-lg"
      >
        <path d="M2 24V8a6 6 0 0 1 6-6h16M76 2h16a6 6 0 0 1 6 6v16M98 76v16a6 6 0 0 1-6 6H76M24 98H8a6 6 0 0 1-6-6V76" />
      </svg>
      <p
        role="status"
        className="absolute inset-x-4 top-4 mx-auto w-fit rounded-md bg-background/90 px-3 py-1.5 text-center text-sm font-medium"
      >
        {!ready
          ? "Waiting for camera access…"
          : (hint ?? "Hold the QR code within the camera view.")}
      </p>
    </>
  );
}
