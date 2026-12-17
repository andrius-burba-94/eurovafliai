import { BoneHeader, BoneRows, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading the board…" measure="column">
      <BoneHeader action />
      <BoneRows rows={3} />
    </LoadingPage>
  );
}
