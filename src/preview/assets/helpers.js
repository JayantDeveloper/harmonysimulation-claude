import { Color } from "three";
import { palette } from "./palette";

export const colorOf = (value, type = "unknown") => {
    try {
        if (value !== undefined && value !== null) return new Color(value);
    } catch {
        // ignore
    }
    return new Color(palette[type] ?? palette.unknown);
};
