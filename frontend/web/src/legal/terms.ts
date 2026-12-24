import type { LegalDocument } from "./document";

const COMPANY = "Omnomnom Sp. z o.o. (adres, NIP, REGON, KRS i kapitał zakładowy zostaną uzupełnione przed publikacją)";

export const terms: LegalDocument = {
  title: "Regulamin",
  lead: "Zasady korzystania z serwisu Homies, w którym właściciele pokazują mieszkania na wynajem, a szukający umawiają oglądanie.",
  sections: [
    { title: "1. Kto prowadzi Homies", text: [`Usługę świadczy drogą elektroniczną ${COMPANY}. Kontakt: do uzupełnienia.`] },
    { title: "2. Co robi Homies, a czego nie", text: ["Homies udostępnia ogłoszenia, wyszukiwarkę, wiadomości i umawianie oglądań. Nie jest stroną umowy najmu, nie pobiera czynszu ani kaucji i nie pośredniczy w płatnościach.", "Korzystanie z serwisu jest obecnie bezpłatne dla szukających i dla właścicieli. O opłatach powiadomimy przed ich wprowadzeniem."] },
    { title: "3. Konto", list: ["Konto zakładasz e-mailem lub numerem telefonu, potwierdzonym jednorazowym kodem.", "Konto jest osobiste. Nie podawaj nikomu kodów ani hasła.", "Do korzystania potrzebujesz przeglądarki z obsługą plików cookie.", "Możesz zrezygnować w każdej chwili, pisząc do nas."] },
    { title: "4. Ogłoszenia", list: ["Ogłoszenie może dodać właściciel albo jego pełnomocnik. Przed publikacją sprawdzamy prawo do mieszkania i zdjęcia.", "Podaj prawdziwe dane i wszystkie stałe koszty. Szukający widzi pełną kwotę miesięczną.", "Dodawaj tylko zdjęcia, do których masz prawo.", "Potwierdzaj aktualność. Ogłoszenie długo niepotwierdzone może przestać być widoczne."] },
    { title: "5. Czego nie wolno", list: ["publikować ofert fałszywych, cudzych lub z mylącą ceną,", "dyskryminować, nękać, oszukiwać ani żądać pieniędzy przed oglądaniem,", "masowo zbierać danych kontaktowych i wysyłać spamu,", "omijać zabezpieczeń serwisu."] },
    { title: "6. Zgłoszenia i decyzje", text: ["Każde ogłoszenie i wiadomość w rozmowie można zgłosić. Zgłoszenia ocenia człowiek. Możemy wstrzymać lub ukryć ogłoszenie, usunąć wiadomość, zablokować zdjęcie albo zamknąć rozmowę.", "Właściciel dostaje informację o wstrzymaniu ogłoszenia i może poprosić o ponowne sprawdzenie. Prawo do sądu i do pozasądowego rozwiązania sporu pozostaje bez zmian."] },
    { title: "7. Kolejność wyników", text: ["Wyniki układamy według wybranego przez Ciebie sortowania, domyślnie od najnowszych. Nikt nie może zapłacić za wyższą pozycję."] },
    { title: "8. Reklamacje", text: ["Reklamację możesz złożyć e-mailem. Odpowiemy w ciągu 14 dni. Konsument może też skorzystać z pomocy rzecznika konsumentów."] },
    { title: "9. Odpowiedzialność i zmiany", text: ["Sprawdzamy prawo do mieszkania i zdjęcia, ale nie gwarantujemy stanu lokalu ani zawarcia umowy. Nic w regulaminie nie ogranicza praw konsumenta wynikających z przepisów.", "O zmianach regulaminu poinformujemy z wyprzedzeniem i z podaniem przyczyny."] },
  ],
};

export const privacy: LegalDocument = {
  title: "Polityka prywatności",
  lead: "Jakie dane zbieramy, po co i kto je widzi. Opisujemy to, co serwis naprawdę robi.",
  sections: [
    { title: "1. Administrator danych", text: [`${COMPANY}. Kontakt w sprawach danych: do uzupełnienia.`] },
    { title: "2. Jakie dane i po co", list: ["Konto: e-mail lub telefon, nazwa. Potrzebne do logowania i kontaktu (umowa).", "Właściciel: imię i nazwisko, dokładny adres mieszkania. Potrzebne do sprawdzenia prawa do lokalu (umowa oraz nasz uzasadniony interes, czyli ochrona przed oszustwem).", "Ogłoszenie, zdjęcia, godziny oglądań, zapisane oferty i wyszukiwania (umowa).", "Wiadomości i oglądania: treść i terminy (umowa).", "Zgłoszenia i nasze decyzje (obowiązek prawny i uzasadniony interes).", "Dane techniczne: adres IP i dziennik zdarzeń bezpieczeństwa (uzasadniony interes)."] },
    { title: "3. Kto co widzi", list: ["Publicznie: treść ogłoszenia, zdjęcia, koszty i przybliżone miejsce. Dokładnego adresu ani imienia i nazwiska z dokumentów nie pokazujemy.", "Druga strona rozmowy: Twoje wiadomości, a numer telefonu tylko wtedy, gdy właściciel wybrał kontakt telefoniczny.", "Zespół Homies: dane potrzebne do sprawdzenia prawa do mieszkania. Przy zgłoszonej wiadomości widzi ją i najwyżej po dwie sąsiednie. Każdy taki dostęp zapisujemy.", "Ze zdjęć usuwamy ukryte dane, na przykład miejsce wykonania."] },
    { title: "4. Komu powierzamy dane", text: ["Dostawcom hostingu, wysyłki e-maili i SMS-ów, na podstawie umów powierzenia. Lista dostawców zostanie uzupełniona przed uruchomieniem. Nie sprzedajemy danych."] },
    { title: "5. Jak długo", text: ["Okresy przechowywania ustali prawnik przed publikacją. Jednorazowe kody tracą ważność po 10 minutach."] },
    { title: "6. Twoje prawa", text: ["Możesz żądać dostępu do danych, ich poprawienia, usunięcia, ograniczenia i przeniesienia oraz wnieść sprzeciw. Możesz też złożyć skargę do Prezesa Urzędu Ochrony Danych Osobowych."] },
    { title: "7. Pliki cookie", text: ["Używamy tylko niezbędnych plików cookie, które utrzymują logowanie, i pamięci karty przeglądarki, na przykład na ostatnie wyniki. Nie ma reklam ani zewnętrznych narzędzi śledzących. Jeśli to się zmieni, najpierw zapytamy o zgodę."] },
    { title: "8. Decyzje automatyczne", text: ["Nie podejmujemy decyzji o ludziach wyłącznie automatycznie. O zgłoszeniach decyduje człowiek."] },
  ],
};
