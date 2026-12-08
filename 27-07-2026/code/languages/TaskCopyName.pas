// ===========================================================================
//  ЗАДАНИЕ 2.4б. Object Pascal (Free Pascal): найти дефект, исправить,
//  запустить.
//
//  Целевой компилятор – Free Pascal 3.2. Сборка и запуск из каталога
//  code/languages (из каталога code туда ведёт команда cd languages):
//      fpc TaskCopyName.pas
//      ./TaskCopyName          (Linux, WSL)
//      .\TaskCopyName.exe      (Windows PowerShell; перед запуском –
//                               chcp 65001, чтобы русский текст вывода
//                               отображался правильно)
//  Без установки: онлайн-компилятор с поддержкой Free Pascal.
//
//  Программа копирует пять имён в поле Name записи TCard и после каждого
//  копирования проверяет соседнее поле Guard.
//
//  Ёмкость поля Name – 16 символов. Завершающего нуля нет: длина хранится
//  отдельно. Во Free Pascal в режиме OBJFPC тип Char занимает 1 байт, все
//  имена записаны в ASCII – один символ равен одному байту.
//
//  Дефектов два: один в параметрах сборки, другой в коде.
//  Условие, критерий приёмки и разбор – в практикуме, шаг 2.4б.
// ===========================================================================

program TaskCopyName;

{$IFDEF FPC}{$MODE OBJFPC}{$ENDIF}
{$H+}
{$RANGECHECKS OFF}

const
  BufSize = 16;                             // ёмкость поля Name в символах

type
  TCard = record
    Name:  array[0..BufSize - 1] of Char;   // поле фиксированной длины
    Guard: array[0..7] of Char;             // соседнее поле записи
    Spill: array[0..47] of Char;            // учебный запас: перелив остаётся
                                            // здесь и не задевает другие данные
  end;

var
  Card: TCard;

procedure CopyName(var Target: TCard; const Source: string);
var
  I: Integer;
begin
  for I := 1 to Length(Source) do
    Target.Name[I - 1] := Source[I];
end;

procedure CheckOne(const Source: string);
var
  I: Integer;
  Copied, GuardText: string;
begin
  FillChar(Card, SizeOf(Card), 0);
  Card.Guard := 'GUARD-OK';

  CopyName(Card, Source);

  Copied := '';
  for I := 0 to BufSize - 1 do
    if Card.Name[I] <> #0 then
      Copied := Copied + Card.Name[I];

  GuardText := '';
  for I := 0 to High(Card.Guard) do
    GuardText := GuardText + Card.Guard[I];

  Write(Length(Source):2, ' симв.: [', Source, '] -> [', Copied, ']');
  if GuardText = 'GUARD-OK' then
    WriteLn('  соседнее поле цело')
  else
    WriteLn('  соседнее поле ИСПОРЧЕНО');
end;

begin
  WriteLn('Ёмкость поля Name: ', BufSize, ' символов');
  WriteLn;
  CheckOne('Petrov S. I.');
  CheckOne('Kuznetsov D. A.');
  CheckOne('Kuznetsova D. A.');
  CheckOne('Aleksandrov A. P.');
  CheckOne('Ivanova Anna Petrovna, security officer');
end.
