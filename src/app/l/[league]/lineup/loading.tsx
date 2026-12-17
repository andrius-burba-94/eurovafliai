import { BoneCourt, BoneHeader, BoneRows, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading the lineup…">
      <BoneHeader action />
      <BoneCourt />
      <BoneRows rows={8} lead="patch" />
    </LoadingPage>
  );
}
