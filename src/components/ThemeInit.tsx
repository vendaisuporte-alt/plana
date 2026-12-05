"use client";
import { useEffect } from "react";
import { applyTheme, getThemeChoice, watchSystemTheme } from "@/lib/theme";

// Sincroniza o tema depois da hidratação e acompanha o sistema quando a
// escolha é "sistema". A primeira aplicação já aconteceu no <head>
// (script inline), antes da pintura, para não piscar.
export default function ThemeInit() {
  useEffect(() => {
    applyTheme(getThemeChoice());
    return watchSystemTheme();
  }, []);
  return null;
}
