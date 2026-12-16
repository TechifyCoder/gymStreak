import React from "react";
import { View, StyleSheet } from "react-native";
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from "react-native-svg";

import { theme } from "../theme";

const MAIN_PATH =
  "M 202 104 L 412 104 L 380 174 L 238 174 L 161 400 L 82 400 L 172 135 C 178 117 187 104 202 104 Z";
const LEFT_BEVEL_PATH =
  "M 202 104 L 412 104 L 398 134 L 214 134 C 206 134 201 138 198 146 L 112 400 L 82 400 L 172 135 C 178 117 187 104 202 104 Z";
const INNER_SHADE_PATH = "M 238 174 L 161 400 L 138 400 L 215 174 Z";
const BAR_PATH = "M 238 224 L 356 224 L 325 292 L 215 292 Z";
const BAR_BEVEL_PATH = "M 238 224 L 356 224 L 345 248 L 230 248 Z";
const SPARK_PATH = "M 424 104 L 442 104 L 428 134 L 410 134 Z";

interface ForgeLogoProps {
  size?: number;
  showRing?: boolean;
}

export function ForgeLogo({ size = 88, showRing = true }: ForgeLogoProps) {
  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 1024 1024">
        <Defs>
          <RadialGradient id="forgeHalo" cx="50%" cy="50%" r="46%">
            <Stop offset="0%" stopColor={theme.colors.accent} stopOpacity="0.34" />
            <Stop offset="48%" stopColor={theme.colors.accent} stopOpacity="0.11" />
            <Stop offset="100%" stopColor={theme.colors.accent} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="forgeDisc" cx="42%" cy="32%" r="72%">
            <Stop offset="0%" stopColor="#1C1B1E" stopOpacity="0.96" />
            <Stop offset="68%" stopColor={theme.colors.surface} stopOpacity="0.95" />
            <Stop offset="100%" stopColor={theme.colors.background} stopOpacity="0.98" />
          </RadialGradient>
          <LinearGradient id="forgeMain" x1="12%" y1="0%" x2="88%" y2="100%">
            <Stop offset="0%" stopColor="#FFC078" />
            <Stop offset="32%" stopColor={theme.colors.accent} />
            <Stop offset="76%" stopColor="#E65700" />
            <Stop offset="100%" stopColor="#AD3700" />
          </LinearGradient>
          <LinearGradient id="forgeFacet" x1="0%" y1="0%" x2="90%" y2="100%">
            <Stop offset="0%" stopColor="#FFE6C8" stopOpacity="0.88" />
            <Stop offset="40%" stopColor="#FFAA5C" stopOpacity="0.56" />
            <Stop offset="100%" stopColor={theme.colors.accent} stopOpacity="0.06" />
          </LinearGradient>
          <LinearGradient id="forgeBar" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FFB366" />
            <Stop offset="52%" stopColor={theme.colors.accent} />
            <Stop offset="100%" stopColor="#CC4800" />
          </LinearGradient>
          <LinearGradient id="forgeSpark" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FFD8AE" />
            <Stop offset="100%" stopColor={theme.colors.accent} />
          </LinearGradient>
          <LinearGradient id="forgeRing" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FF9A4D" stopOpacity="0.82" />
            <Stop offset="52%" stopColor={theme.colors.accent} stopOpacity="0.32" />
            <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.05" />
          </LinearGradient>
        </Defs>

        <Circle cx="512" cy="512" r="460" fill="url(#forgeHalo)" />

        {showRing ? (
          <>
            <Circle
              cx="512"
              cy="512"
              r="386"
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="8"
            />
            <Circle
              cx="512"
              cy="512"
              r="386"
              fill="none"
              stroke="url(#forgeRing)"
              strokeWidth="12"
              strokeDasharray="1640 790"
              strokeLinecap="round"
              rotation={-135}
              origin="512, 512"
            />
            <Circle
              cx="512"
              cy="512"
              r="338"
              fill="url(#forgeDisc)"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="4"
            />
          </>
        ) : null}

        <G transform={`translate(512, 512) scale(${showRing ? 1.2 : 1.85}) translate(-262, -252)`}>
          <G transform="translate(0, 9)" opacity="0.62">
            <Path d={MAIN_PATH} fill="#4A1700" />
            <Path d={BAR_PATH} fill="#4A1700" />
          </G>
          <Path d={MAIN_PATH} fill="url(#forgeMain)" />
          <Path d={LEFT_BEVEL_PATH} fill="url(#forgeFacet)" opacity="0.9" />
          <Path d={INNER_SHADE_PATH} fill="#8F2E00" opacity="0.34" />
          <Path d={BAR_PATH} fill="url(#forgeBar)" />
          <Path d={BAR_BEVEL_PATH} fill="url(#forgeFacet)" opacity="0.88" />
          <Path d={SPARK_PATH} fill="url(#forgeSpark)" />
          <Path
            d="M 206 109 L 403 109"
            stroke="#FFE4C2"
            strokeWidth="2.8"
            strokeLinecap="round"
            opacity="0.72"
          />
          <Path
            d="M 242 229 L 347 229"
            stroke="#FFE4C2"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.66"
          />
        </G>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
});
