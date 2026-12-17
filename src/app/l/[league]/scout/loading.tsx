import { BoneHeader, BoneRows, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading the waiver wire…">
      <BoneHeader />
      <BoneRows rows={4} lead="patch" />
      <BoneRows rows={8} lead="patch" />
    </LoadingPage>
  );
}
