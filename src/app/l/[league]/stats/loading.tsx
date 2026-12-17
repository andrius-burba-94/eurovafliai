import { BoneHeader, BoneRows, BoneStrip, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading the stats…">
      <BoneHeader action />
      <BoneStrip cells={4} />
      <div className="grid gap-6 lg:grid-cols-2">
        <BoneRows rows={8} />
        <BoneRows rows={8} lead="patch" />
      </div>
    </LoadingPage>
  );
}
