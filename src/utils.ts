import { Action } from "./main";

export const getRandomAction = (actions: Action[]) => {
  const randomIndex = Math.floor(Math.random() * actions.length);
  return actions[randomIndex];
}
