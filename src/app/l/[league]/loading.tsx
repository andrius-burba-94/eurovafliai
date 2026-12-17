import { BoneFigure, BoneHeader, BoneRows, BoneTiles, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading the league…">
      <BoneHeader />
      <BoneFigure beside={2} />
      <BoneTiles count={3} />
      <BoneRows rows={8} lead="rank" />
    </LoadingPage>
  );
}
