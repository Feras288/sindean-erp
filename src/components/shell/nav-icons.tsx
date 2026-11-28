import React from "react";
import {
  BadgeCheck,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  ClipboardList,
  ClockAlert,
  CreditCard,
  Factory,
  FileCheck2,
  GitBranch,
  GitCompareArrows,
  Layers,
  LayoutDashboard,
  Printer,
  Radar,
  Scale,
  ScanLine,
  ScrollText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  Truck,
  UsersRound,
} from "lucide-react";
import type { DetailedNavIconName } from "@/components/dashboard/navigation-registry";

export function renderDetailedNavIcon(
  icon: DetailedNavIconName,
  className = "h-4 w-4 shrink-0"
): React.ReactNode {
  switch (icon) {
    case "layout-dashboard":
      return <LayoutDashboard className={className} />;
    case "git-branch":
      return <GitBranch className={className} />;
    case "clipboard-list":
      return <ClipboardList className={className} />;
    case "sliders":
      return <SlidersHorizontal className={className} />;
    case "file-check":
      return <FileCheck2 className={className} />;
    case "shield-check":
      return <ShieldCheck className={className} />;
    case "git-compare":
      return <GitCompareArrows className={className} />;
    case "printer":
      return <Printer className={className} />;
    case "layers":
      return <Layers className={className} />;
    case "factory":
      return <Factory className={className} />;
    case "scan-line":
      return <ScanLine className={className} />;
    case "badge-check":
      return <BadgeCheck className={className} />;
    case "clock-alert":
      return <ClockAlert className={className} />;
    case "boxes":
      return <Boxes className={className} />;
    case "credit-card":
      return <CreditCard className={className} />;
    case "truck":
      return <Truck className={className} />;
    case "bar-chart":
      return <BarChart3 className={className} />;
    case "book-open":
      return <BookOpen className={className} />;
    case "scale":
      return <Scale className={className} />;
    case "users-round":
      return <UsersRound className={className} />;
    case "bell":
      return <Bell className={className} />;
    case "scroll-text":
      return <ScrollText className={className} />;
    case "settings":
      return <Settings className={className} />;
    case "store":
      return <Store className={className} />;
    case "radar":
      return <Radar className={className} />;
  }
}
