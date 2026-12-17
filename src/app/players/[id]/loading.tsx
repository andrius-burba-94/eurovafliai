import { BoneHeader, BoneRows, BoneStrip, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading the player…" measure="column">
      <BoneHeader crest="portrait" />
      <BoneStrip cells={4} />
      <BoneRows rows={8} titled={false} lead="rank" />
    </LoadingPage>
  );
}
