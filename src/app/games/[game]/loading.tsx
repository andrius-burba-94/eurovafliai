import { BoneRows, BoneScoreboard, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading the box score…" measure="broad">
      <BoneScoreboard />
      <div className="grid gap-6 lg:grid-cols-2">
        <BoneRows rows={10} lead="patch" />
        <BoneRows rows={10} lead="patch" />
      </div>
    </LoadingPage>
  );
}
