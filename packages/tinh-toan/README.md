# tinh-toan

Luật tính của app: ghép đêm, cán cân ngủ, khoảng quen thuộc, giờ ngủ tối nay. Chỉ là hàm thuần: không gọi mạng, không lưu gì, giờ hiện tại luôn được truyền vào.

`google.ts` là nơi duy nhất biết dữ liệu Google trông ra sao. Mỗi hàm trả `{ records, rejected }`, trong đó `rejected` ghi vị trí và lý do của bản ghi hỏng.

| Việc                 | Hàm                                      |
| -------------------- | ---------------------------------------- |
| Đọc dữ liệu Google   | `readSleep`, `readWorkouts`, `readDaily` |
| Ghép đêm bị đứt      | `stitchNights`                           |
| Cán cân ngủ          | `sleepBalance`                           |
| Khoảng quen thuộc    | `usualRange`, `compareToUsual`           |
| Dấu hiệu khác thường | `earlySignal`                            |
| Giờ ngủ tối nay      | `planBedtime`                            |
| So sánh tập muộn     | `compareLateWorkouts`                    |
| Vì sao thiếu một đêm | `readNightWear`                          |
| Chu kỳ có đều không  | `readCycleSpread`                        |

## Luật mặc định

| Luật                                                | Mặc định                                                                  |
| --------------------------------------------------- | ------------------------------------------------------------------------- |
| Khoảng thức tối đa để ghép hai giấc thành một đêm   | 120 phút                                                                  |
| Khung giờ của một đêm                               | bắt đầu từ 20:00 đến trước 12:00                                          |
| Giấc dài từ 3 giờ                                   | luôn tính là đêm, kể cả ban ngày (lệch múi giờ)                           |
| Giấc dưới 1 giờ, bắt đầu và kết thúc trong buổi tối | không ghép vào đêm                                                        |
| Ngày của một đêm                                    | ngày thức dậy, theo giờ nơi thức dậy                                      |
| Mục tiêu ngủ                                        | 7 giờ 15 phút cho cả ngày, gồm giấc trưa                                  |
| Lệch mục tiêu tối đa 10 phút                        | coi như đủ; lệch hơn thì tính trọn                                        |
| Ngày có giấc chưa rõ số phút                        | để trống, không tính vào cán cân                                          |
| Số đêm tối thiểu để tính cán cân                    | 5 trên 14                                                                 |
| Khoảng quen thuộc                                   | trung vị ± 2 × độ lệch của 30 ngày trước, cần ít nhất 14 ngày             |
| Dấu hiệu khác thường                                | 2 chỉ số cùng ngày, hoặc 1 chỉ số lệch cùng hướng 3 ngày liền             |
| Giờ dậy                                             | sớm hơn giữa giờ dậy thường ngày và việc đầu tiên trừ 30 phút             |
| So sánh tập muộn                                    | cần ít nhất 5 đêm mỗi nhóm                                                |
| Vòng không đo đêm qua                               | một khoảng trống nhịp tim từ nửa đêm ngủ quen trở lên                     |
| Chu kỳ dài ngắn không đều                           | dài nhất trừ ngắn nhất hơn 7 ngày, trong 6 chu kỳ gần nhất, cần ít nhất 3 |

Tham số cuối của mỗi hàm đổi được các mặc định này. `earlySignal` chỉ nêu điều khác thường, không chẩn đoán. `compareLateWorkouts` cho biết chênh lệch, không cho biết nguyên nhân.
