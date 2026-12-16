/**
 * Forge Android home screen widgets (ForgeSmall 2x2 & ForgeWide 4x2).
 * Uses only react-native-android-widget primitives (FlexWidget, TextWidget, SvgWidget).
 * Never displays tokens, emails, names, or coordinates.
 */
import React from "react";
import { FlexWidget, SvgWidget, TextWidget } from "react-native-android-widget";
import type { WidgetViewState } from "./selectWidgetState";

const BG_COLOR        = "#0A0A0B";
const BORDER_COLOR    = "#1F1F24";
const TEXT_WHITE      = "#F5F3EF";
const TEXT_MUTED      = "#8A8A93";
const TEXT_DIM        = "#55555C";
const ACCENT_ORANGE   = "#FF7A1A";
const SUCCESS_GREEN   = "#3DDC97";

function flameSvg(color: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${color}"><path d="M12 2c.7 2.4 2.8 4.4 4.3 6.3C17.8 10.2 19 12.1 19 14.5a7 7 0 0 1-14 0c0-2.1 1-3.9 2.4-5.4.1 1.4.8 2.4 1.8 2.9-.3-2.6.8-6.4 2.8-10Z"/></svg>`;
}

export function ForgeSmallWidget({ state }: { state: WidgetViewState }) {
  const flameColor = state.dimmed ? TEXT_DIM : ACCENT_ORANGE;
  const numColor = state.dimmed ? TEXT_DIM : TEXT_WHITE;
  const labelText =
    state.streak === null ? "—" : state.streak === 1 ? "day" : "days";

  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{
        height: "match_parent",
        width: "match_parent",
        flexDirection: "column",
        justifyContent: "space-between",
        alignItems: "center",
        backgroundColor: BG_COLOR,
        borderColor: BORDER_COLOR,
        borderWidth: 1,
        borderRadius: 20,
        paddingVertical: 14,
        paddingHorizontal: 12,
      }}
    >
      <SvgWidget
        svg={flameSvg(flameColor)}
        style={{ width: 22, height: 22 }}
      />

      <FlexWidget
        style={{
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        <TextWidget
          text={state.streak === null ? "—" : String(state.streak)}
          style={{
            fontSize: 38,
            fontWeight: "bold",
            color: numColor,
          }}
        />
        <TextWidget
          text={state.kind === "empty" ? state.statusText : labelText}
          maxLines={2}
          style={{
            fontSize: state.kind === "empty" ? 11 : 12,
            color: TEXT_MUTED,
            textAlign: "center",
          }}
        />
      </FlexWidget>

      <FlexWidget
        style={{
          width: 10,
          height: 10,
          borderRadius: 5,
          backgroundColor: state.dotColor,
        }}
      />
    </FlexWidget>
  );
}

export function ForgeWideWidget({ state }: { state: WidgetViewState }) {
  const flameColor = state.dimmed ? TEXT_DIM : ACCENT_ORANGE;
  const numColor = state.dimmed ? TEXT_DIM : TEXT_WHITE;
  const labelText =
    state.streak === null ? "" : state.streak === 1 ? "day" : "days";

  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{
        height: "match_parent",
        width: "match_parent",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        backgroundColor: BG_COLOR,
        borderColor: BORDER_COLOR,
        borderWidth: 1,
        borderRadius: 20,
        paddingVertical: 14,
        paddingHorizontal: 18,
      }}
    >
      {/* Left: mirrors ForgeSmall */}
      <FlexWidget
        style={{
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          paddingRight: 16,
          flexGap: 2,
        }}
      >
        <SvgWidget
          svg={flameSvg(flameColor)}
          style={{ width: 20, height: 20 }}
        />
        <TextWidget
          text={state.streak === null ? "—" : String(state.streak)}
          style={{
            fontSize: 36,
            fontWeight: "bold",
            color: numColor,
          }}
        />
        {labelText ? (
          <TextWidget
            text={labelText}
            style={{
              fontSize: 11,
              color: TEXT_MUTED,
            }}
          />
        ) : null}
        <FlexWidget
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: state.dotColor,
            marginTop: 2,
          }}
        />
      </FlexWidget>

      {/* Right: Best streak + status + badge countdown */}
      <FlexWidget
        style={{
          flex: 1,
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "flex-start",
          flexGap: 4,
        }}
      >
        {state.bestStreak !== null ? (
          <TextWidget
            text={`Best ${state.bestStreak}`}
            style={{
              fontSize: 15,
              fontWeight: "bold",
              color: SUCCESS_GREEN,
            }}
          />
        ) : null}

        <TextWidget
          text={state.statusText}
          maxLines={2}
          style={{
            fontSize: state.kind === "empty" ? 15 : 16,
            fontWeight: "600",
            color: state.dimmed ? TEXT_MUTED : TEXT_WHITE,
          }}
        />

        {state.badgeLine ? (
          <TextWidget
            text={state.badgeLine}
            maxLines={2}
            style={{
              fontSize: 12,
              color: ACCENT_ORANGE,
            }}
          />
        ) : null}
      </FlexWidget>
    </FlexWidget>
  );
}
