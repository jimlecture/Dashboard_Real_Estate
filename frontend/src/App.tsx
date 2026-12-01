import React, { useState } from "react";
import { Layout, type TabId } from "./components/Layout";
import { FilterProvider } from "./context/FilterContext";
import { DistributionPage } from "./pages/DistributionPage";
import { EquityClusteringPage } from "./pages/EquityClusteringPage";
import { HypothesisPage } from "./pages/HypothesisPage";
import { OverviewPage } from "./pages/OverviewPage";
import { RegressionPage } from "./pages/RegressionPage";
import { TimeSeriesPage } from "./pages/TimeSeriesPage";

const AppContent: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>("overview");

  return (
    <Layout activeTab={activeTab} onSelectTab={setActiveTab}>
      {activeTab === "overview" && <OverviewPage />}
      {activeTab === "distribution" && <DistributionPage />}
      {activeTab === "hypothesis" && <HypothesisPage />}
      {activeTab === "regression" && <RegressionPage />}
      {activeTab === "timeseries" && <TimeSeriesPage />}
      {activeTab === "equity" && <EquityClusteringPage />}
    </Layout>
  );
};

export default function App() {
  return (
    <FilterProvider>
      <AppContent />
    </FilterProvider>
  );
}
