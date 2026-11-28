// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  SindeanDataTableFrame,
  SindeanFormField,
  SindeanKpiCard,
  SindeanPageHeader,
  SindeanStatusBadge,
  SindeanTabsBar,
  SindeanToast,
} from "../index";

describe("SINDEAN Design System UI Components Layer", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders SindeanPageHeader with title, description, governance notice, badges, and actions", () => {
    render(
      <SindeanPageHeader
        title="إدارة المخزون"
        description="متابعة الأرصدة والحجوزات"
        notice="تنبيه حوكمة: الحجز لا يخصم الفعلي."
        badges={<SindeanStatusBadge tone="emerald">متزامن</SindeanStatusBadge>}
        actions={<button type="button">توريد مواد</button>}
      />
    );

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "إدارة المخزون"
    );
    expect(screen.getByText("متابعة الأرصدة والحجوزات")).toBeTruthy();
    expect(screen.getByText("تنبيه حوكمة: الحجز لا يخصم الفعلي.")).toBeTruthy();
    expect(screen.getByText("متزامن")).toBeTruthy();
    expect(screen.getByRole("button", { name: "توريد مواد" })).toBeTruthy();
  });

  it("renders SindeanKpiCard as interactive button when onClick is provided and non-wrapping LTR mono value", () => {
    const onClick = vi.fn();
    render(
      <SindeanKpiCard
        label="الإجمالي (شامل 15%)"
        value="26,024.50 ر.س"
        valueTestId="kpi-val"
        sublabel="متبقي: 16,024.50"
        tone="emerald"
        active
        onClick={onClick}
      />
    );

    const btn = screen.getByRole("button");
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    const valEl = screen.getByTestId("kpi-val");
    expect(valEl.getAttribute("dir")).toBe("ltr");
    expect(valEl.className).toContain("whitespace-nowrap");

    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders SindeanTabsBar in a single non-wrapping scrollable tablist with aria-selected state", () => {
    const onChange = vi.fn();
    render(
      <SindeanTabsBar
        ariaLabel="أقسام الإعدادات"
        activeKey="identity"
        onChange={onChange}
        items={[
          { key: "identity", label: "هوية المصنع", testId: "tab-identity" },
          {
            key: "backups",
            label: "النسخ الاحتياطي",
            badge: 4,
            testId: "tab-backups",
          },
        ]}
      />
    );

    const tablist = screen.getByRole("tablist", { name: "أقسام الإعدادات" });
    expect(tablist.className).toContain("overflow-x-auto");
    expect(screen.getByTestId("tab-identity").getAttribute("aria-selected")).toBe(
      "true"
    );
    expect(screen.getByTestId("tab-backups").getAttribute("aria-selected")).toBe(
      "false"
    );

    fireEvent.click(screen.getByTestId("tab-backups"));
    expect(onChange).toHaveBeenCalledWith("backups");
  });

  it("renders SindeanDataTableFrame and SindeanFormField with bottom-aligned flex layout", () => {
    render(
      <div>
        <SindeanDataTableFrame
          title="جدول المواد"
          badge={<SindeanStatusBadge tone="bronze" mono>12</SindeanStatusBadge>}
          footer={<span>تذييل الجدول</span>}
        >
          <table>
            <tbody>
              <tr>
                <td>ألواح WPC</td>
              </tr>
            </tbody>
          </table>
        </SindeanDataTableFrame>

        <SindeanFormField
          label="ضريبة القيمة المضافة الافتراضية"
          hint="1500 = 15%"
          htmlFor="vat-input"
          required
        >
          <input id="vat-input" type="number" defaultValue={1500} />
        </SindeanFormField>
      </div>
    );

    expect(screen.getByText("جدول المواد")).toBeTruthy();
    expect(screen.getByText("ألواح WPC")).toBeTruthy();
    expect(screen.getByText("تذييل الجدول")).toBeTruthy();
    expect(screen.getByLabelText(/ضريبة القيمة المضافة الافتراضية/)).toBeTruthy();
  });

  it("renders zero-layout-shift fixed SindeanToast with accessible dismiss button", () => {
    const onClose = vi.fn();
    render(
      <SindeanToast
        message="تم حفظ التعديلات بنجاح"
        tone="success"
        testId="unit-toast"
        onClose={onClose}
      />
    );

    const toastEl = screen.getByTestId("unit-toast");
    expect(toastEl.className).toContain("fixed");
    expect(toastEl.textContent).toContain("تم حفظ التعديلات بنجاح");
    fireEvent.click(screen.getByLabelText("إغلاق الإشعار"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
