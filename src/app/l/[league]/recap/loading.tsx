import { BoneFigure, BoneHeader, BoneRows, BoneText, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading this round…">
      <BoneHeader action />
      <BoneText lines={4} />
      <BoneFigure beside={1} />
      <BoneRows rows={8} lead="rank" />
    </LoadingPage>
  );
}
