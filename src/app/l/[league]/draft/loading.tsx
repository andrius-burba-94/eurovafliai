import { BoneBoard, BoneHeader, BoneRows, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading the room…">
      <BoneHeader />
      <BoneBoard teams={8} rounds={3} />
      <BoneRows rows={6} lead="patch" />
    </LoadingPage>
  );
}
