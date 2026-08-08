import { registerRoot, Composition } from "remotion";
import { TripVideo, totalDurationInFrames, type TripVideoProps } from "@/remotion/TripVideo";

const defaultProps: TripVideoProps = {
  title: "",
  stops: [],
  segments: [],
  staticMapUrl: "",
  mapFrame: { center: { latitude: 0, longitude: 0 }, zoom: 1, width: 1080, height: 1920 },
  width: 1080,
  height: 1920,
  fps: 30,
};

function RemotionRoot() {
  return (
    <Composition
      id="TripVideo"
      component={TripVideo}
      durationInFrames={150}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={defaultProps}
      calculateMetadata={async ({ props }) => ({
        durationInFrames: totalDurationInFrames(props.stops, props.segments, props.fps),
        fps: props.fps,
        width: props.width,
        height: props.height,
      })}
    />
  );
}

registerRoot(RemotionRoot);
