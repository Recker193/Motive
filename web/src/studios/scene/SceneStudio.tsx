import type { AppProps } from "../../suite/types";
import { Panel } from "../../components/ui";

/** 3D app (Blender-like). Owned by the 3D agent: replace this stub. */
export default function SceneStudio(props: AppProps) {
  void props;
  return (
    <Panel title="3D" subtitle="Scene editor: in progress.">
      <p className="text-sm">Coming next: primitives, transforms, materials, lights, camera and render to the shelf.</p>
    </Panel>
  );
}
