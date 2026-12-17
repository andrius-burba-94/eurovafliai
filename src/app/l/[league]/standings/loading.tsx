import { BoneHeader, BonePodium, BoneRows, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading the table…">
      <BoneHeader action />
      <BonePodium />
      <BoneRows rows={10} lead="rank" />
    </LoadingPage>
  );
}
