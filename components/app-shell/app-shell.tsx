"use client";

import {
  BarChart3Icon,
  CableIcon,
  ChartColumnIcon,
  ChartPieIcon,
  DatabaseBackupIcon,
  HandCoinsIcon,
  FileTextIcon,
  FileClockIcon,
  LogOutIcon,
  MapPinnedIcon,
  NetworkIcon,
  PackageOpenIcon,
  PhoneIcon,
  RadioTowerIcon,
  TablePropertiesIcon,
  TargetIcon,
  TrophyIcon,
  ReceiptTextIcon,
  WandSparklesIcon,
  UploadCloudIcon,
  WifiIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { logoutAction } from "@/lib/auth/actions";

const navigation = [
  { href: "/organization-overview", label: "ภาพรวมสายงาน ป.", icon: ChartPieIcon },
  { href: "/op-service-overview", label: "ภาพรวม อป. รายบริการ", icon: ChartColumnIcon },
  { href: "/op-area-overview", label: "ภาพรวม อป. รายพื้นที่", icon: MapPinnedIcon },
  { href: "/expense-overview", label: "ภาพรวมรายจ่าย", icon: ReceiptTextIcon },
  { href: "/income-expense", label: "รายได้-รายจ่าย", icon: HandCoinsIcon },
  { href: "/revenue-ranking", label: "รายงาน Ranking", icon: TrophyIcon },
  { href: "/broadband-revenue", label: "รายได้ Broadband", icon: WifiIcon },
  { href: "/datacom-revenue", label: "รายได้ Datacom", icon: CableIcon },
  { href: "/fixed-line-revenue", label: "รายได้ Fixed Line", icon: PhoneIcon },
  { href: "/mobile-retail-revenue", label: "รายได้ Mobile Retail", icon: RadioTowerIcon },
  { href: "/ict-solution-revenue", label: "รายได้ ICT-Solution", icon: NetworkIcon },
  { href: "/digital-revenue", label: "รายได้ Digital", icon: WandSparklesIcon },
  {
    href: "/asset-development-revenue",
    label: "รายได้พัฒนาสินทรัพย์",
    icon: PackageOpenIcon,
  },
  { href: "/e-office-revenue", label: "รายได้ e-Office", icon: FileTextIcon },
  { href: "/reports", label: "รายงานรายได้", icon: TablePropertiesIcon },
  {
    href: "/revenue-targets",
    label: "เป้าหมายรายได้",
    icon: TargetIcon,
    ownerOnly: true,
  },
  { href: "/upload", label: "นำเข้าไฟล์", icon: UploadCloudIcon, ownerOnly: true },
  { href: "/expense-upload", label: "นำเข้าไฟล์รายจ่าย", icon: ReceiptTextIcon, ownerOnly: true },
  { href: "/imports", label: "ประวัติการนำเข้า", icon: FileClockIcon, ownerOnly: true },
  { href: "/backup", label: "สำรองข้อมูล", icon: DatabaseBackupIcon, ownerOnly: true },
] as const;

function getPageTitle(pathname: string) {
  if (pathname.startsWith("/organization-overview")) return "ภาพรวมสายงาน ป.";
  if (pathname.startsWith("/op-service-overview")) return "ภาพรวม อป. รายบริการ";
  if (pathname.startsWith("/op-area-overview")) return "ภาพรวม อป. รายพื้นที่";
  if (pathname.startsWith("/expense-overview")) return "ภาพรวมรายจ่าย";
  if (pathname.startsWith("/income-expense")) return "รายได้-รายจ่าย";
  if (pathname.startsWith("/revenue-ranking")) return "รายงาน Ranking";
  if (pathname.startsWith("/broadband-revenue")) return "รายได้ Broadband";
  if (pathname.startsWith("/datacom-revenue")) return "รายได้ Datacom";
  if (pathname.startsWith("/fixed-line-revenue")) return "รายได้ Fixed Line";
  if (pathname.startsWith("/mobile-retail-revenue")) return "รายได้ Mobile Retail";
  if (pathname.startsWith("/ict-solution-revenue")) return "รายได้ ICT-Solution";
  if (pathname.startsWith("/digital-revenue")) return "รายได้ Digital";
  if (pathname.startsWith("/asset-development-revenue")) return "รายได้พัฒนาสินทรัพย์";
  if (pathname.startsWith("/e-office-revenue")) return "รายได้ e-Office";
  if (pathname.startsWith("/reports")) return "รายงานรายได้";
  if (pathname.startsWith("/explorer")) return "สำรวจรายได้";
  if (pathname.startsWith("/revenue-targets")) return "ตั้งเป้าหมายรายได้";
  if (pathname.startsWith("/upload")) return "นำเข้าไฟล์รายได้";
  if (pathname.startsWith("/expense-upload")) return "นำเข้าไฟล์รายจ่าย";
  if (pathname.startsWith("/imports")) return "ประวัติการนำเข้า";
  if (pathname.startsWith("/backup")) return "สำรองข้อมูล";
  return "ภาพรวมรายได้";
}

export function AppShell({
  children,
  userLabel,
  readOnly,
}: {
  children: React.ReactNode;
  userLabel: string;
  readOnly: boolean;
}) {
  const pathname = usePathname();

  return (
    <SidebarProvider style={{ "--sidebar-width": "14rem" } as React.CSSProperties}>
      <Sidebar collapsible="offcanvas">
        <SidebarHeader className="p-4">
          <Link href="/dashboard" className="flex items-center gap-3 rounded-md focus-ring">
            <div className="grid size-9 place-items-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
              <BarChart3Icon />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">ระบบสรุปรายได้</p>
              <p className="truncate text-xs text-sidebar-foreground/65">รายเดือนและรายได้สะสม</p>
            </div>
          </Link>
        </SidebarHeader>
        <SidebarSeparator />
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {navigation
                  .filter((item) => !(readOnly && "ownerOnly" in item))
                  .map((item) => {
                    const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
                    return (
                      <SidebarMenuItem key={item.href}>
                        <SidebarMenuButton
                          render={<Link href={item.href} />}
                          isActive={isActive}
                          size="lg"
                          tooltip={item.label}
                        >
                          <item.icon />
                          <span>{item.label}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="p-3">
          <Separator className="bg-sidebar-border" />
          <div className="px-2 py-1">
            <p className="truncate text-xs font-medium">{userLabel}</p>
            <p className="text-xs text-sidebar-foreground/55">
              {readOnly ? "ผู้ดูข้อมูล · อ่านอย่างเดียว" : "เจ้าของระบบ"}
            </p>
          </div>
          <form action={logoutAction}>
            <Button
              type="submit"
              variant="ghost"
              className="w-full justify-start text-sidebar-foreground"
            >
              <LogOutIcon data-icon="inline-start" />
              ออกจากระบบ
            </Button>
          </form>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="min-w-0 overflow-x-hidden">
        <header className="sticky top-0 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur sm:px-6">
          <SidebarTrigger aria-label="เปิดหรือปิดเมนู" />
          <Separator orientation="vertical" className="h-5" />
          <p className="font-heading text-sm font-semibold sm:text-base">
            {getPageTitle(pathname)}
          </p>
          <p className="ml-auto hidden text-xs text-muted-foreground sm:block">
            ข้อมูลส่วนตัว · ไม่เผยแพร่สาธารณะ
          </p>
        </header>
        <div className="min-w-0 flex-1 p-4 sm:p-6">{children}</div>
        <footer className="flex min-h-9 shrink-0 items-center justify-center gap-2 border-t border-sidebar-border bg-sidebar px-4 py-2 text-center text-[11px] font-medium tracking-[0.03em] text-sidebar-foreground sm:text-xs">
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-sidebar-primary shadow-[0_0_10px_var(--sidebar-primary)]"
          />
          <p>[ พัฒนาแอพโดย นายนที สุศีลสัมพันธ์ (ตลอป.) ]</p>
        </footer>
      </SidebarInset>
    </SidebarProvider>
  );
}
