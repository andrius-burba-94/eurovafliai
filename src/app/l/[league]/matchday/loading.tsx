import { BoneFigure, BoneHeader, BoneRows, BoneTiles, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading the round…">
      <BoneHeader action />
      <BoneFigure beside={2} />
      <BoneTiles count={6} />
      <BoneRows rows={8} lead="rank" />
    </LoadingPage>
  );
}
