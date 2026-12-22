import type { Page } from "@playwright/test";
import QRCode from "qrcode";

/** Puts an imitation camera into the page. It has no picture yet; `hold` puts a
    code in front of it, or nothing. `denied` refuses the camera instead. */
export async function fakeCamera(page: Page, { denied = false } = {}) {
  await page.evaluate((denied) => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const context = canvas.getContext("2d")!;
    const camera = { picture: null as HTMLImageElement | null, running: 0 };
    Object.assign(window, { labCamera: camera });
    const draw = () => {
      // A dark doorway, with somebody's phone in it.
      context.fillStyle = "#1b1f27";
      context.fillRect(0, 0, 640, 480);
      if (camera.picture) context.drawImage(camera.picture, 170, 90, 300, 300);
    };
    navigator.mediaDevices.getUserMedia = async () => {
      if (denied) throw new DOMException("Denied", "NotAllowedError");
      draw();
      const stream = canvas.captureStream(15);
      const [track] = stream.getVideoTracks();
      const stop = track.stop.bind(track);
      const frames = setInterval(draw, 66);
      camera.running++;
      track.stop = () => {
        clearInterval(frames);
        camera.running--;
        stop();
      };
      return stream;
    };
  }, denied);
  return {
    async hold(code: string | null) {
      const source =
        code &&
        (await QRCode.toDataURL(code, {
          width: 300,
          margin: 4,
          errorCorrectionLevel: "M",
        }));
      await page.evaluate(async (source) => {
        const picture = source ? new Image() : null;
        if (picture) {
          picture.src = source!;
          await picture.decode();
        }
        (
          window as unknown as { labCamera: { picture: unknown } }
        ).labCamera.picture = picture;
      }, source);
    },
    /** How many camera streams are still open. */
    running: () =>
      page.evaluate(
        () =>
          (window as unknown as { labCamera: { running: number } }).labCamera
            .running,
      ),
  };
}
