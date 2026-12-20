import { EntryScreen } from "@/components/oracle/entry-screen";
import { TopBar } from "@/components/oracle/top-bar";

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-black">
      <TopBar />
      <EntryScreen />
    </div>
  );
}
