// How loud August is, start to finish, measured from the recording itself. The
// lit part is the third and fourth A parts, as Rabbithole's timeline has them.
export const WAVE = [15,25,30,25,52,58,66,72,58,72,78,67,80,84,88,78,75,85,87,99,72,74,59,80,70,60,76,65,73,81,96,89,68,74,79,74,69,76,71,68,64,59,72,79,86,82,82,77,80,62,66,74,76,96,90,87,95,100,100,81,100,77,87,67,91,95,72,77,67,73,61,70,92,87,80,87,97,92,94,87,87,93,100,95,99,87,29,10,1,0];
export const LONG = 179.16, FROM = 49.25, TO = 76.55, CLIP = 48.25;
export const at = (i) => +((i + 0.5) * LONG / WAVE.length).toFixed(2);
