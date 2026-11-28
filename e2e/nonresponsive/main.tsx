import React from "react";
import { createRoot } from "react-dom/client";
import { ProfilesPageClient } from "../../src/components/admin/profiles/profiles-page-client";
import "../../src/app/globals.css";
createRoot(document.getElementById("root")!).render(<div data-admin><div className="content"><ProfilesPageClient title="Synthetic profiles — local test only" /></div></div>);
