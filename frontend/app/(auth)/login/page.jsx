import { Suspense } from "react";
import Login from "../../../src/views/Login";
import LoadingScreen from "../../../src/components/LoadingScreen";

export default function Page() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <Login />
    </Suspense>
  );
}
