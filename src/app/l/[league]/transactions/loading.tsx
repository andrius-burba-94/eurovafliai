import { BoneHeader, BoneRows, BoneText, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading the trades…">
      <BoneHeader action />
      <BoneRows rows={4} />
      <BoneText lines={1} />
      <BoneRows rows={6} titled={false} />
    </LoadingPage>
  );
}
