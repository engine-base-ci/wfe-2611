// K-1522 カード「実行の進み」の入口（K-1519 の束ね build.mjs が 1 枚の HTML にする）
import { mountCard } from "../../build/mount";
import { RunCard } from "./run-card";

mountCard(RunCard);
