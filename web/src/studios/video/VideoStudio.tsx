import type { AppProps } from "../../suite/types";
import Studios from "../Studios";

/**
 * Video app (DaVinci Resolve-like). Owned by the video agent: replace this.
 * Until then it shows the colour grade and motion timeline that already work.
 */
export default function VideoStudio({ publish }: AppProps) {
  return <Studios seed={null} only={["color"]} publish={publish} />;
}
