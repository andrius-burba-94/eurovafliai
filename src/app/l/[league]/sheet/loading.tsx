import { BoneHeader, BoneRows, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading the sheet…" measure="column">
      <BoneHeader action />
      <BoneRows rows={12} lead="rank" />
    </LoadingPage>
  );
}
