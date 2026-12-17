import { BoneHeader, BoneRows, BoneStrip, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading the roster…">
      <BoneHeader crest="round" />
      <BoneStrip cells={8} />
      <BoneRows rows={13} lead="patch" />
    </LoadingPage>
  );
}
