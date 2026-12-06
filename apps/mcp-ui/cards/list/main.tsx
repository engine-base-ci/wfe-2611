// K-1519 カード「一覧」の入口（build.mjs が 1 枚の HTML に束ねる）
import { mountCard } from "../../build/mount";
import { ListCard } from "./list-card";
import "./list.css";

mountCard(ListCard);
